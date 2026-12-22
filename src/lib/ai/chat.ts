import { listCharactersForWork } from "@/lib/characters/store";
import { listExpressionsForWork } from "@/lib/expressions/store";
import { listImagesForWork } from "@/lib/images/store";
import { getWorkLayout } from "@/lib/layout/repository";
import { listRubyPresets } from "@/lib/ruby/store";
import { listSettingDocumentsForWork } from "@/lib/settings/store";
import { getDocForOwnedUnit, getWork, listUnitsForWork, listWorks } from "@/lib/works/store";
import { listTermsForWork, listTimelineForWork } from "@/lib/world/store";
import { listAiBackups } from "./action-backup";
import { getEffectivePlan } from "@/lib/billing/store";
import {
  ClientCallRequiredError,
  callTextProvider,
  isLocalProvider,
  isClientCallProvider,
  sanitizeConversationMessages,
} from "./client";
import { recordAiUsage } from "./quota";
import { resolveTextProvider } from "./system-provider";
import { applyChatActions, extractChatActions, type ChatActionResult } from "./chat-actions";

export interface WorkChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface WorkChatInput {
  workId: string;
  message: string;
  history?: WorkChatMessage[];
  providerId?: string;
  clientText?: string;
}

export interface WorkChatResult {
  text: string;
  provider: string;
  model: string;
  /** AI が実際に保存・更新した設定の結果。操作が無ければ undefined */
  actions?: ChatActionResult[];
}

export const CHAT_SYSTEM = `あなたは日本語小説の執筆を支える、簡潔で実務的なAIアシスタントです。

ユーザーは作品の本文、人物、世界観、年表、設定資料を管理しています。渡された作品コンテキストと会話履歴の流れを根拠に、設定の整理、執筆方針、内容の確認、アイデア出しを日本語で手伝ってください。

- これまでの会話の文脈（提案した内容や検討中のアイデア）を踏まえて自然に応答する
- 回答は見出しや箇条書きを必要なときだけ使い、すぐ次にできることが分かる形にする
- コンテキストに無い事実を作品の設定として断定しない。不明なら確認する
- 小説本文の執筆や場面の続きを頼まれたら、前置きより本文案を優先する
- 口調は親しみやすく、簡潔にする

# アプリ内の操作 (保存・変更・削除・復元)
ユーザーがアプリ内のデータの保存・変更・削除・復元を依頼したときは、返答の最後に操作ブロックを付けます。アプリがこのブロックを読み取り、実際に実行します。作品情報・話(巻/章/話/場面)・本文・人物・用語・年表・設定資料・表現集・ルビプリセット・レイアウト・画像・別作品の作成まで、画面でできる操作はすべてここから実行できます。

\`\`\`novellm
{"actions":[{"type":"character.update","name":"太郎","fields":{"age":"18歳"}}]}
\`\`\`

使える操作 (対象は名前・タイトル・本文テキストでも指定できるが、update / delete / doc.set など既存項目を指す操作では、コンテキストに付いている [id:...] の値を対応する ID 引数 (unitId / characterId / termId / timelineId / documentId / expressionId / presetId) に必ず入れること。同名の項目が複数ある場合は ID がないと操作できない):
- work.update … fields{title, author} (この作品のタイトル・著者)
- work.create … title、author (新しい作品を作る)
- work.delete … 引数なし (この作品を丸ごと削除)
- unit.create … kind(volume|chapter|episode|scene)、title、parentTitle / parentId (親の話、任意)
- unit.update … title、unitId、newTitle、parentTitle / parentId (移動先の親。null でルートへ)
- unit.delete … title、unitId
- doc.set … unitTitle、unitId、text (平文。1行=1段落)、mode: replace (全文置き換え) | append (末尾へ追記)
- doc.restore_revision … unitTitle、unitId、revisionId (任意。省略時は最新の履歴)
- character.create … name、fields{kana, color, role, age, appearance, personality, background, aliases[], notes}
- character.update … name、characterId、newName、fields{変更分だけ}、clear[空にしたい項目名]
- character.delete … name、characterId
- term.create / term.update / term.delete … term、update / delete は termId も、新規は fields{reading, category, description, notes}、update は newTerm / clear も可
- timeline.create / timeline.update / timeline.delete … title、update / delete は timelineId も、fields{dateLabel, description}、update は newTitle / clear も可
- setting_document.create … title、body
- setting_document.update … title、documentId、newTitle、body (全文置き換えのときだけ)
- setting_document.delete … title、documentId
- expression.create … text、fields{type(metaphor|emotion|scene|action|other), intensity(1-5), emotionTags[], sceneTags[], usageConditions, avoidConditions, sourceMemo, isFixed}
- expression.update … text (現在の表現)、expressionId、newText、fields{変更分だけ}
- expression.delete … text、expressionId
- ruby_preset.create … name、fields{rubyStyle(kanji|katakana|latin|all), emphStyle(dot|circle|open|none), dictionary[{surface, ruby}], emphWords[], maxRubyLength, scope(work|global)}
- ruby_preset.update … name、presetId、newName、fields{変更分だけ}
- ruby_preset.delete … name、presetId (プリセットだけはバックアップ復元の対象外)
- layout.update … fields{direction(horizontal|vertical), fontFamily(serif|sans), fontSize, lineHeight, letterSpacing, padding, columns(1|2), charsPerLine, linesPerPage, pageView}
- image.delete … kind(cover|character、任意)、characterName / characterId (任意)、index (新しい順の何番目か。省略時 0)
- backup.create … label (任意。今の状態を手動で保存)
- backup.list … 引数なし
- backup.restore … backupId (任意。省略時はこの作品の最新)
- undo … 引数なし (直近の自動バックアップへ戻す)

守ること:
- 操作ブロックは、ユーザーが保存・変更・削除・復元を依頼したときだけ付ける。提案・相談・雑談のときは付けない
- 対象は作品コンテキストにある項目から選ぶ。見つからない項目を update / delete にしない。どの項目も同名が複数あっても [id:...] で区別できるので、ID を付けて操作する
- 新規は create、既存の修正は update、削除は delete。項目を空にしたいときは update の clear に項目名を入れる (空文字は「変更なし」として扱われる)
- 削除・全文置き換え・復元など元に戻しにくい操作は、実行前に作品全体の自動バックアップが自動で作られる。ユーザーが明確に頼んだら実行してよく、実行後は「自動バックアップから戻せる」ことを短く伝える。頼まれていない削除を勝手に実行しない
- doc.set の replace はルビ・圏点などの装飾が平文では保持できない。本文の履歴 (リビジョン) と自動バックアップの両方に残ることも伝える
- fields には変更する項目だけを入れる。既存の文章を丸ごと書き換えるのは、ユーザーが明確に望んだときだけ
- 操作は 1 つのブロックにまとめて最大 20 件。ブロックの中は JSON だけにする
- 本文では、何をしたかを短く日本語で伝える (ブロックの内容をそのまま繰り返さない)
- 課金・プラン変更、パスワード、パスキー、API キー (BYOK)、アカウント削除はチャットでは扱えない。頼まれたら設定画面を案内する
`;

function clip(text: string, max: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length <= max ? normalized : `${normalized.slice(0, Math.max(0, max - 1))}…`;
}

/** 作品内の登録済み情報を会話用にコンパクトに整える */
export async function buildWorkChatContext(userId: string, workId: string): Promise<string> {
  const work = await getWork(userId, workId);
  if (!work) throw new Error("作品が見つかりません");

  // getWork による所有者確認後の workId なので、各一覧を並列で読める。
  const [units, characters, terms, timeline, documents] = await Promise.all([
    listUnitsForWork(workId),
    listCharactersForWork(workId),
    listTermsForWork(workId),
    listTimelineForWork(workId),
    listSettingDocumentsForWork(workId),
  ]);

  // 追加コンテキストは失敗しても会話自体を止めない (古い環境ではテーブル等が無い場合がある)
  const safe = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch {
      return null;
    }
  };
  const [expressions, presets, layout, images, backups, otherWorks, docExcerpts] = await Promise.all([
    safe(() => listExpressionsForWork(workId)),
    safe(() => listRubyPresets(userId, workId)),
    safe(() => getWorkLayout(userId, workId)),
    safe(() => listImagesForWork(userId, workId)),
    safe(() => listAiBackups(userId, workId)),
    safe(() => listWorks(userId)),
    safe(async () => {
      const excerpts: { title: string; text: string }[] = [];
      for (const unit of units.filter((u) => u.docExists).slice(0, 15)) {
        const doc = await getDocForOwnedUnit(unit.id);
        if (doc && doc.plainText.trim() !== "") {
          excerpts.push({ title: unit.title || "(無題)", text: clip(doc.plainText, 240) });
        }
      }
      return excerpts;
    }),
  ]);

  const blocks: string[] = [`# 作品\n${work.title}${work.author ? ` / ${work.author}` : ""}`];
  if (units.length > 0) {
    blocks.push(
      `# 話\n${units
        .slice(0, 80)
        .map((unit, index) => `- [id:${unit.id}] ${index + 1}. ${unit.title || "(無題)"} (${unit.charCount.toLocaleString()}字)`)
        .join("\n")}`,
    );
  }
  if (characters.length > 0) {
    blocks.push(
      `# 人物\n${characters
        .slice(0, 30)
        .map((character) => {
          const details = [character.role, character.age, character.personality]
            .filter(Boolean)
            .map((value) => clip(value, 120));
          return `- [id:${character.id}] ${character.name}${details.length > 0 ? `: ${details.join(" / ")}` : ""}`;
        })
        .join("\n")}`,
    );
  }
  if (terms.length > 0) {
    blocks.push(
      `# 世界観・用語\n${terms
        .slice(0, 40)
        .map((term) => `- [id:${term.id}] ${term.term}${term.category ? ` (${term.category})` : ""}: ${clip(term.description, 160)}`)
        .join("\n")}`,
    );
  }
  if (timeline.length > 0) {
    blocks.push(
      `# 年表\n${timeline
        .slice(0, 30)
        .map((point) => `- [id:${point.id}] ${point.dateLabel ? `${point.dateLabel}: ` : ""}${point.title}${point.description ? ` — ${clip(point.description, 140)}` : ""}`)
        .join("\n")}`,
    );
  }
  if (documents.length > 0) {
    blocks.push(
      `# 設定資料\n${documents
        .slice(0, 12)
        .map((document) => `- [id:${document.id}] ${document.title}: ${clip(document.body, 420)}`)
        .join("\n")}`,
    );
  }

  if (docExcerpts && docExcerpts.length > 0) {
    blocks.push(
      `# 本文の冒頭 (抜粋)\n${docExcerpts.map((d) => `- ${d.title}: ${d.text}`).join("\n")}`,
    );
  }
  if (expressions && expressions.length > 0) {
    blocks.push(
      `# 表現集\n${expressions
        .slice(0, 30)
        .map((e) => `- [id:${e.id}] ${clip(e.text, 80)} (${e.type} / 強さ${e.intensity})`)
        .join("\n")}`,
    );
  }
  if (presets && presets.length > 0) {
    blocks.push(
      `# ルビプリセット\n${presets
        .slice(0, 20)
        .map((preset) => `- [id:${preset.id}] ${preset.name} (${preset.workId ? "この作品専用" : "全作品共通"} / ${preset.rubyStyle} / ${preset.emphStyle} / 辞書${preset.rules.dictionary.length}件)`)
        .join("\n")}`,
    );
  }
  if (layout) {
    blocks.push(
      `# レイアウト\n${layout.direction === "vertical" ? "縦書き" : "横書き"} / ${layout.fontFamily} / ${layout.fontSize}px / 行間${layout.lineHeight} / ${layout.charsPerLine}字×${layout.linesPerPage}行 / ${layout.columns}段`,
    );
  }
  if (images && images.length > 0) {
    blocks.push(
      `# 画像 (新しい順)\n${images
        .slice(0, 20)
        .map((image, index) => `- ${index}. ${image.kind === "cover" ? "表紙" : "人物"} ${image.createdAt.slice(0, 10)} ${clip(image.prompt, 60)}`)
        .join("\n")}`,
    );
  }
  if (backups && backups.length > 0) {
    blocks.push(
      `# バックアップ (復元は backupId で指定)\n${backups
        .slice(0, 5)
        .map((backup) => `- ${backup.id} ${backup.createdAt.slice(0, 16).replace("T", " ")} ${backup.label}`)
        .join("\n")}`,
    );
  }
  if (otherWorks && otherWorks.length > 1) {
    blocks.push(
      `# あなたの他の作品\n${otherWorks
        .filter((w) => w.id !== workId)
        .slice(0, 20)
        .map((w) => `- ${w.title}`)
        .join("\n")}`,
    );
  }

  // プロンプトを必要以上に大きくしない。作品の基本情報は先頭に残す。
  return blocks.join("\n\n").slice(0, 24_000);
}

export async function runWorkChat(userId: string, input: WorkChatInput): Promise<WorkChatResult> {
  const message = input.message.trim();
  if (message === "") throw new Error("メッセージを入力してください");

  const [plan, context] = await Promise.all([
    getEffectivePlan(userId),
    buildWorkChatContext(userId, input.workId),
  ]);
  const provider = await resolveTextProvider(userId, plan, input.providerId);
  if (!provider) throw new Error("AI が利用できません。AI設定を確認してください。");

  const system = `${CHAT_SYSTEM}\n\n# 作品コンテキスト\n${context}`;

  const validHistory = (input.history ?? []).filter((h) => h.content.trim().length > 0);
  const conversation = sanitizeConversationMessages([
    ...validHistory,
    { role: "user", content: message },
  ]);

  const historySection = validHistory.length > 0
    ? `# これまでの会話\n${validHistory.map((h) => `${h.role === "user" ? "ユーザー" : "アシスタント"}: ${h.content}`).join("\n\n")}\n\n`
    : "";
  const user = `${context}\n\n${historySection}# ユーザーのメッセージ\n${message}`;

  let text: string;
  if (input.clientText) {
    text = input.clientText;
  } else if (isClientCallProvider(provider.baseUrl) || isLocalProvider(provider.baseUrl)) {
    throw new ClientCallRequiredError({
      provider: {
        baseUrl: provider.baseUrl,
        model: provider.model,
        apiKey: provider.apiKey,
        protocol: provider.protocol,
      },
      system,
      user,
      messages: conversation,
      maxTokens: 4000,
    });
  } else {
    const result = await callTextProvider({
      provider,
      system,
      user,
      messages: conversation,
      maxTokens: 4000,
      reasoningEffort: "low",
    });
    text = result.text;
    await recordAiUsage(userId, {
      textTokens: (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0),
      costUsd: result.usage?.costUsd,
    });
  }

  const parsed = extractChatActions(text);
  const results =
    parsed.actions.length > 0
      ? await applyChatActions(userId, input.workId, parsed.actions)
      : [];
  if (parsed.invalid > 0) {
    // 形式が合わなかった操作は黙って捨てず、画面に理由を出す
    results.push({
      type: "unknown",
      label: "設定操作",
      ok: false,
      detail: `内容を解釈できませんでした（${parsed.invalid}件）`,
    });
  }
  if (results.length > 0) {
    console.log(
      `[ai] chat actions applied=${results.filter((result) => result.ok).length} failed=${results.filter((result) => !result.ok).length}`,
    );
  }

  const reply =
    parsed.text.trim() ||
    (results.length > 0 ? "設定を更新しました。内容は下の一覧で確認できます。" : text.trim());

  return {
    text: reply,
    provider: provider.label,
    model: provider.model,
    actions: results.length > 0 ? results : undefined,
  };
}
