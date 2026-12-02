import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { getDoc, getWork, listUnits } from "@/lib/works/store";
import {
  docJsonToKakuyomu,
  docJsonToMarkdown,
  docJsonToNarouWithEmph,
  docJsonToPlain,
} from "@/lib/works/export";

const withTitle =
  (render: (docJson: string) => string) =>
  (docJson: string, title?: string): string =>
    title ? `${title}\n\n${render(docJson)}` : render(docJson);

const FORMATS = {
  txt: { render: docJsonToPlain, ext: "txt", label: "テキスト" },
  kakuyomu: { render: withTitle(docJsonToKakuyomu), ext: "txt", label: "カクヨム記法" },
  narou: { render: withTitle(docJsonToNarouWithEmph), ext: "txt", label: "なろう記法" },
  md: { render: docJsonToMarkdown, ext: "md", label: "Markdown" },
} as const;

type FormatKey = keyof typeof FORMATS;

/** 作品全文の一括エクスポート（移行・保全用）。話を並び順に連結して返す */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const formatParam = new URL(request.url).searchParams.get("format") ?? "txt";
  const format = (formatParam in FORMATS ? formatParam : "txt") as FormatKey;
  try {
    const work = await getWork(auth.userId, id);
    if (!work) throw new Error("作品が見つかりません");
    const units = await listUnits(auth.userId, id);
    const leaves = units.filter((unit) => unit.kind === "episode" || unit.kind === "scene");
    const parts: string[] = [`${work.title}\n`];
    for (const unit of leaves) {
      const doc = await getDoc(auth.userId, unit.id);
      if (!doc) continue;
      parts.push(FORMATS[format].render(doc.docJson, unit.title || undefined));
    }
    const content = parts.join("\n\n");
    const filename = `${work.title || "novellm"}_full.${FORMATS[format].ext}`;
    return new NextResponse(content, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
