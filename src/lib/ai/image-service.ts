import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { workImages } from "@/lib/db/schema";
import { getDefaultImageProviderWithKey, getDefaultProviderWithKey } from "@/lib/byok/store";
import { listCharacters } from "@/lib/characters/store";
import { listTerms } from "@/lib/world/store";
import { getWork } from "@/lib/works/store";
import { deleteImage, putImage } from "@/lib/images/storage";
import { callTextProvider } from "./client";
import { callImageProvider } from "./image";
import { IMAGE_PROMPT_SYSTEM, characterPromptUser, coverPromptUser } from "./image-prompts";

export type ImageKind = "cover" | "character";

export interface GenerateImageInput {
  workId: string;
  kind: ImageKind;
  characterId?: string;
  textProviderId?: string;
  imageProviderId?: string;
}

export interface GeneratedImageResult {
  id: string;
  workId: string;
  characterId: string | null;
  kind: ImageKind;
  /** 生成直後はデータ URL、一覧取得時は /api/images/<id> */
  url: string;
  prompt: string;
  createdAt: string;
}

function cleanPrompt(text: string): string {
  return text
    .trim()
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/```$/i, "")
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 1500);
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * 作品を解析して画像プロンプトを作り、画像プロバイダーで生成して R2 に保存する。
 * 同じ対象(表紙 / 各キャラクター)の古い画像は置き換える。
 */
export async function generateWorkImage(
  userId: string,
  input: GenerateImageInput,
): Promise<GeneratedImageResult> {
  const work = await getWork(userId, input.workId);
  if (!work) throw new Error("作品が見つかりません");

  const textProvider = await getDefaultProviderWithKey(userId, input.textProviderId);
  if (!textProvider) {
    throw new Error("テキスト用の AI プロバイダーが未設定です。AI設定で登録してください。");
  }
  const imageProvider = await getDefaultImageProviderWithKey(userId, input.imageProviderId);
  if (!imageProvider) {
    throw new Error(
      "画像生成用のプロバイダーが未設定です。AI設定で種類を「画像」にして登録してください。",
    );
  }

  let prompt: string;
  let size: string;
  let characterId: string | null = null;

  if (input.kind === "cover") {
    const [characters, terms] = await Promise.all([
      listCharacters(userId, input.workId),
      listTerms(userId, input.workId),
    ]);
    const result = await callTextProvider({
      provider: textProvider,
      system: IMAGE_PROMPT_SYSTEM,
      user: coverPromptUser(work, characters, terms),
      maxTokens: 2000,
      reasoningEffort: "low",
    });
    prompt = cleanPrompt(result.text);
    size = "1024x1536";
  } else {
    if (!input.characterId) throw new Error("キャラクターを指定してください");
    const characters = await listCharacters(userId, input.workId);
    const character = characters.find((c) => c.id === input.characterId);
    if (!character) throw new Error("人物が見つかりません");
    characterId = character.id;
    const result = await callTextProvider({
      provider: textProvider,
      system: IMAGE_PROMPT_SYSTEM,
      user: characterPromptUser(work.title, character),
      maxTokens: 2000,
      reasoningEffort: "low",
    });
    prompt = cleanPrompt(result.text);
    size = "1024x1024";
  }

  if (prompt === "") throw new Error("画像プロンプトを作れませんでした");

  const image = await callImageProvider(imageProvider, prompt, size);
  const id = crypto.randomUUID();
  const storageKey = `${input.workId}/${input.kind}-${id}`;
  await putImage(storageKey, image.bytes, image.mimeType);

  const db = await getDb();
  const old = await db
    .select()
    .from(workImages)
    .where(
      and(
        eq(workImages.workId, input.workId),
        eq(workImages.kind, input.kind),
        characterId ? eq(workImages.characterId, characterId) : isNull(workImages.characterId),
      ),
    );
  for (const row of old) {
    await db.delete(workImages).where(eq(workImages.id, row.id));
    await deleteImage(row.storageKey);
  }

  await db.insert(workImages).values({
    id,
    workId: input.workId,
    characterId,
    kind: input.kind,
    storageKey,
    mimeType: image.mimeType,
    prompt,
  });

  return {
    id,
    workId: input.workId,
    characterId,
    kind: input.kind,
    // KV の反映待ちを避けるため、生成直後はデータ URL を返す
    url: `data:${image.mimeType};base64,${toBase64(image.bytes)}`,
    prompt,
    createdAt: new Date().toISOString(),
  };
}
