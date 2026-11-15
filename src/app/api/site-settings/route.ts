/**
 * サイト設定(サイト自体のレイアウト)の読み書き API。
 *
 * - GET:  現在の設定を返す(管理画面の初期表示用)
 * - PUT:  設定を保存する(オーナーのみ)。ボディは siteSettingsSchema で検証する
 * - どちらもオーナーのみ。未ログインは 401、オーナー以外は 403。
 */

import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { isSiteOwner } from "@/lib/billing/store";
import { getSiteSettings, saveSiteSettings } from "@/lib/site-settings/store";
import { siteSettingsSchema } from "@/lib/site-settings/types";

const FORBIDDEN = { error: "この操作は管理者のみ可能です" } as const;

/** ログイン + オーナー判定。失敗時はそのまま返せるレスポンスを返す */
async function requireSiteOwner(): Promise<{ userId: string } | { response: NextResponse }> {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth;

  try {
    if (!(await isSiteOwner(auth.userId))) {
      return { response: NextResponse.json(FORBIDDEN, { status: 403 }) };
    }
  } catch (e) {
    return { response: errorResponse(e) };
  }
  return { userId: auth.userId };
}

export async function GET() {
  const auth = await requireSiteOwner();
  if ("response" in auth) return auth.response;

  try {
    return NextResponse.json({ settings: await getSiteSettings() });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(request: Request) {
  const auth = await requireSiteOwner();
  if ("response" in auth) return auth.response;

  const parsed = siteSettingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力が不正です(サイト設定)" }, { status: 400 });
  }

  try {
    const settings = await saveSiteSettings(parsed.data);
    return NextResponse.json({ settings });
  } catch (e) {
    return errorResponse(e);
  }
}
