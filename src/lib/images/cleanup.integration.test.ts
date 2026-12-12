import { describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { aiActionBackups, users, workImages } from "@/lib/db/schema";
import { deleteAccount } from "@/lib/account/delete";
import { createWork, deleteWork } from "@/lib/works/store";
import { putImage, readImage } from "./storage";

// DB を使うテストは専用の SQLite ファイルで動かす(他の integration テストと同じ流儀)
process.env.SQLITE_PATH = `.data/test-image-cleanup-${crypto.randomUUID()}.db`;

const USER_A = "user-cleanup-a";
const USER_B = "user-cleanup-b";

async function setupUser(id: string): Promise<void> {
  const db = await getDb();
  await db.insert(users).values({ id, email: `${id}@example.com` });
}

async function addImage(workId: string, kind: "cover" | "character"): Promise<string> {
  const db = await getDb();
  const id = crypto.randomUUID();
  const storageKey = `${workId}/${kind}-${id}`;
  await putImage(storageKey, new Uint8Array([1, 2, 3]), "image/png");
  await db.insert(workImages).values({
    id,
    workId,
    kind,
    storageKey,
    mimeType: "image/png",
  });
  return storageKey;
}

describe("画像実体の後始末 (実 DB)", () => {
  it("アカウント削除で自分の画像とバックアップ退避画像が消え、他ユーザーの画像は残る", async () => {
    await setupUser(USER_A);
    await setupUser(USER_B);
    const workA = await createWork(USER_A, { title: "Aの作品" });
    const workB = await createWork(USER_B, { title: "Bの作品" });
    const coverA = await addImage(workA.id, "cover");
    const charA = await addImage(workA.id, "character");
    const coverB = await addImage(workB.id, "cover");

    // AI バックアップへ退避した画像
    const backupKey = `ai-backup/${crypto.randomUUID()}/${crypto.randomUUID()}`;
    await putImage(backupKey, new Uint8Array([4, 5, 6]), "image/png");
    const db = await getDb();
    await db.insert(aiActionBackups).values({
      id: crypto.randomUUID(),
      userId: USER_A,
      workId: workA.id,
      payload: "{}",
      imagesJson: JSON.stringify([{ backupKey }]),
    });

    await deleteAccount(USER_A);

    expect(await readImage(coverA)).toBeNull();
    expect(await readImage(charA)).toBeNull();
    expect(await readImage(backupKey)).toBeNull();
    expect(await readImage(coverB)).not.toBeNull();
  });

  it("作品削除でその作品の画像実体が消える", async () => {
    const work = await createWork(USER_B, { title: "消す作品" });
    const cover = await addImage(work.id, "cover");
    await deleteWork(USER_B, work.id);
    expect(await readImage(cover)).toBeNull();
  });
});
