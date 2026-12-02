import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { workImages, works } from "@/lib/db/schema";
import { getWork } from "@/lib/works/store";
import { deleteImage } from "./storage";

export interface WorkImageRow {
  id: string;
  workId: string;
  characterId: string | null;
  kind: "cover" | "character";
  url: string;
  prompt: string;
  createdAt: string;
}

function toRow(row: typeof workImages.$inferSelect): WorkImageRow {
  return {
    id: row.id,
    workId: row.workId,
    characterId: row.characterId,
    kind: row.kind,
    url: `/api/images/${row.id}`,
    prompt: row.prompt,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listImagesForWork(
  userId: string,
  workId: string,
): Promise<WorkImageRow[]> {
  const work = await getWork(userId, workId);
  if (!work) throw new Error("作品が見つかりません");
  const db = await getDb();
  const rows = await db
    .select()
    .from(workImages)
    .where(eq(workImages.workId, workId))
    .orderBy(desc(workImages.createdAt));
  return rows.map(toRow);
}

export async function getImageForUser(
  userId: string,
  imageId: string,
): Promise<typeof workImages.$inferSelect | null> {
  const db = await getDb();
  const row = (
    await db
      .select({ image: workImages })
      .from(workImages)
      .innerJoin(works, eq(workImages.workId, works.id))
      .where(and(eq(workImages.id, imageId), eq(works.userId, userId)))
      .limit(1)
  )[0];
  return row?.image ?? null;
}

export async function deleteWorkImage(userId: string, imageId: string): Promise<void> {
  const row = await getImageForUser(userId, imageId);
  if (!row) throw new Error("画像が見つかりません");
  const db = await getDb();
  await db.delete(workImages).where(eq(workImages.id, imageId));
  await deleteImage(row.storageKey);
}

/** 公開作品の表紙画像だけを、未ログインでも取得できるようにするための参照。 */
export async function getPublicCoverImage(
  imageId: string,
): Promise<typeof workImages.$inferSelect | null> {
  const db = await getDb();
  const row = (
    await db
      .select({ image: workImages })
      .from(workImages)
      .innerJoin(works, eq(workImages.workId, works.id))
      .where(
        and(
          eq(workImages.id, imageId),
          eq(workImages.kind, "cover"),
          eq(works.visibility, "public"),
        ),
      )
      .limit(1)
  )[0];
  return row?.image ?? null;
}
