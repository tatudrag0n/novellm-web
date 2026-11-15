import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { countWorks, getEffectivePlan, planLimits } from "@/lib/billing/store";
import { PLANS } from "@/lib/billing/plans";
import {
  BACKUP_MAX_BYTES,
  backupFileName,
  exportAllBackup,
  importBackup,
} from "@/lib/works/backup";

const ImportSchema = z.object({
  mode: z.enum(["new", "overwrite"]).default("new"),
  backup: z.unknown().optional(),
});

/** 全作品を JSON ファイルとして書き出す */
export async function GET() {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  try {
    const backup = await exportAllBackup(auth.userId);
    return new NextResponse(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${backupFileName(new Date())}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return errorResponse(e, 500);
  }
}

/** バックアップ JSON を復元する */
export async function POST(request: Request) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;

  const text = await request.text().catch(() => "");
  if (text.trim() === "") {
    return NextResponse.json({ error: "バックアップの内容がありません" }, { status: 400 });
  }
  if (new TextEncoder().encode(text).length > BACKUP_MAX_BYTES) {
    return NextResponse.json(
      { error: `バックアップが大きすぎます(${Math.floor(BACKUP_MAX_BYTES / (1024 * 1024))}MB まで)` },
      { status: 413 },
    );
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "JSON として読み取れません" }, { status: 400 });
  }

  const parsed = ImportSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "復元モードが不正です" }, { status: 400 });
  }
  const mode = parsed.data.mode;
  const payload = parsed.data.backup ?? json;

  try {
    // 新規追加はプランの作品数上限に従う
    if (mode === "new") {
      const plan = await getEffectivePlan(auth.userId);
      const limit = planLimits(plan).works;
      if (limit !== null) {
        const incoming = Array.isArray((payload as { works?: unknown }).works)
          ? ((payload as { works: unknown[] }).works ?? []).length
          : 0;
        const existing = await countWorks(auth.userId);
        if (existing + incoming > limit) {
          return NextResponse.json(
            {
              error: `${PLANS[plan].name} プランは作品 ${limit} 件までです。プランをアップグレードしてください。`,
              code: "PLAN_REQUIRED",
            },
            { status: 403 },
          );
        }
      }
    }
    const result = await importBackup(payload, auth.userId, { mode });
    return NextResponse.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
