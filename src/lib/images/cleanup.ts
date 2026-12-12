import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { aiActionBackups, workImages, works } from "@/lib/db/schema";
import { deleteImage } from "./storage";

/**
 * 画像実体(KV)の後始末。
 *
 * DB 行は ON DELETE CASCADE で消えるが、KV の実体は自動では消えない。
 * アカウント削除・作品削除の前にキーを集めておき、DB 削除後に消す。
 *
 * 削除はベストエフォート: KV の書き込み無料枠(1,000/日。削除も書き込みに
 * 数える)を使い切っている場合などに失敗しても、アカウント削除や作品削除
 * 自体は止めない。失敗した実体は DB 行が無いため画面からは到達できず、
 * キーに UUID を含むため推測もできない。失敗はログに残す。
 */

export async function collectImageKeysForWork(workId: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .select({ storageKey: workImages.storageKey })
    .from(workImages)
    .where(eq(workImages.workId, workId));
  return rows.map((r) => r.storageKey);
}

export async function collectImageKeysForCharacter(
  characterId: string,
): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .select({ storageKey: workImages.storageKey })
    .from(workImages)
    .where(eq(workImages.characterId, characterId));
  return rows.map((r) => r.storageKey);
}

/**
 * ユーザーの全作品の画像キーと、AI バックアップへ退避した画像キーを集める。
 * バックアップ行(ai_action_backups)は users の CASCADE で消えるが、
 * 退避先キー(ai-backup/<backupId>/<imageId>)の実体は残るため含める。
 */
export async function collectImageKeysForUser(userId: string): Promise<string[]> {
  const db = await getDb();
  const imageRows = await db
    .select({ storageKey: workImages.storageKey })
    .from(workImages)
    .innerJoin(works, eq(workImages.workId, works.id))
    .where(eq(works.userId, userId));
  const backupRows = await db
    .select({ imagesJson: aiActionBackups.imagesJson })
    .from(aiActionBackups)
    .where(eq(aiActionBackups.userId, userId));

  const keys = new Set<string>(imageRows.map((r) => r.storageKey));
  for (const row of backupRows) {
    try {
      const images = JSON.parse(row.imagesJson) as Array<{ backupKey?: unknown }>;
      for (const image of images) {
        if (typeof image.backupKey === "string" && image.backupKey !== "") {
          keys.add(image.backupKey);
        }
      }
    } catch {
      // 壊れた JSON は無視する(実体が残っても到達不能)
    }
  }
  return [...keys];
}

/** キーの実体を消す。失敗しても例外にせず、失敗したキーを返す。 */
export async function deleteImagesBestEffort(keys: string[]): Promise<string[]> {
  const failed: string[] = [];
  for (const key of keys) {
    try {
      await deleteImage(key);
    } catch (e) {
      failed.push(key);
      console.error(`画像実体の削除に失敗しました: ${key}`, e);
    }
  }
  return failed;
}
