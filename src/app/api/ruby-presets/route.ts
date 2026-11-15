import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { createRubyPreset, ensureDefaultPresets, listRubyPresets } from "@/lib/ruby/store";
import { rubyPresetCreateSchema } from "@/lib/ruby/validate";

/** プリセット一覧。?workId= を付けると「共通＋その作品専用」に絞る */
export async function GET(request: Request) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;

  const workId = new URL(request.url).searchParams.get("workId");
  try {
    // 初回アクセス時に初期プリセット（標準・なろう・カクヨム・英語カタカナ）を作る
    await ensureDefaultPresets(auth.userId);
    return NextResponse.json({ presets: await listRubyPresets(auth.userId, workId) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(request: Request) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;

  const parsed = rubyPresetCreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "プリセット名・ルビ対象・圏点スタイルを確認してください" },
      { status: 400 },
    );
  }

  try {
    const preset = await createRubyPreset(auth.userId, {
      name: parsed.data.name,
      workId: parsed.data.workId ?? null,
      rubyStyle: parsed.data.rubyStyle,
      emphStyle: parsed.data.emphStyle,
      rules: parsed.data.rules,
    });
    return NextResponse.json({ preset });
  } catch (e) {
    return errorResponse(e);
  }
}
