import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { annotateSegments, annotateText } from "@/lib/ruby/annotate";
import { collectWorkTerms, getRubyPreset } from "@/lib/ruby/store";
import { rubyPresetApplySchema } from "@/lib/ruby/validate";

/**
 * 選択範囲のテキストにプリセットを適用する。
 * 作品の世界観用語・人物名（読みつき）を extraTerms として辞書に足す。
 */
export async function POST(request: Request) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;

  const parsed = rubyPresetApplySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "適用するテキストとプリセットを指定してください" },
      { status: 400 },
    );
  }

  try {
    const [preset, extraTerms] = await Promise.all([
      getRubyPreset(auth.userId, parsed.data.presetId),
      collectWorkTerms(parsed.data.workId, auth.userId),
    ]);
    if (!preset) {
      return NextResponse.json({ error: "プリセットが見つかりません" }, { status: 404 });
    }
    if (preset.workId !== null && preset.workId !== parsed.data.workId) {
      return NextResponse.json(
        { error: "このプリセットは別の作品専用です" },
        { status: 400 },
      );
    }

    return NextResponse.json({
      preset: { id: preset.id, name: preset.name },
      segments: parsed.data.segments
        ? annotateSegments(
            parsed.data.segments,
            preset,
            [...(parsed.data.extraTerms ?? []), ...extraTerms],
          )
        : annotateText(parsed.data.text ?? "", preset, [
            ...(parsed.data.extraTerms ?? []),
            ...extraTerms,
          ]),
      extraTermCount: extraTerms.length,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
