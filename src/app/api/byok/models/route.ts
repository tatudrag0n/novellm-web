import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getProviderWithKey } from "@/lib/byok/store";
import { listModels } from "@/lib/byok/list-models";
import { isPrivateOrLocalBaseUrl } from "@/lib/byok/host";
import { isAllowedBaseUrl, listModelsSchema } from "@/lib/byok/validate";
import type { ProviderKind, ProviderProtocol } from "@/lib/byok/types";

/**
 * プロバイダーのモデル一覧取得。
 * 登録済みプロバイダー（id 指定）は保存済みキーで、追加フォーム（下書き）は
 * 入力中のキーで取得する。キーの値はレスポンス・ログに出さない。
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = listModelsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues.map((i) => i.message).join(" / "), models: [] },
      { status: 400 },
    );
  }
  const input = parsed.data;
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json(
      { ok: false, message: "ログインが必要です", models: [] },
      { status: 401 },
    );
  }

  let target: {
    baseUrl: string;
    protocol: ProviderProtocol;
    kind: ProviderKind;
    apiKey: string;
  };

  if (input.id) {
    const stored = await getProviderWithKey(userId, input.id);
    if (!stored) {
      return NextResponse.json(
        { ok: false, message: "プロバイダーが見つかりません", models: [] },
        { status: 404 },
      );
    }
    target = {
      baseUrl: input.baseUrl ?? stored.baseUrl,
      protocol: input.protocol ?? stored.protocol,
      kind: input.kind ?? stored.kind,
      // 編集フォームで新しいキーが入力されていればそちらを優先する
      apiKey: input.apiKey ?? stored.apiKey,
    };
  } else {
    if (!input.baseUrl || !input.apiKey) {
      return NextResponse.json(
        { ok: false, message: "baseUrl / apiKey が必要です", models: [] },
        { status: 400 },
      );
    }
    target = {
      baseUrl: input.baseUrl,
      protocol: input.protocol ?? "openai_chat",
      kind: input.kind ?? "text",
      apiKey: input.apiKey,
    };
  }

  // ローカル / プライベートネットワークはサーバーから到達できない。
  // ブラウザ側の直接呼び出しで処理する対象なので、ここでは弾く
  if (isPrivateOrLocalBaseUrl(target.baseUrl)) {
    return NextResponse.json(
      {
        ok: false,
        message:
          "ローカル / プライベートネットワークのエンドポイントはブラウザから直接接続します",
        models: [],
      },
      { status: 400 },
    );
  }
  if (!isAllowedBaseUrl(target.baseUrl)) {
    return NextResponse.json(
      { ok: false, message: "base URL が許可されていません", models: [] },
      { status: 400 },
    );
  }

  const result = await listModels(target);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
