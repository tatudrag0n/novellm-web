import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/auth";
import { getProviderWithKey } from "@/lib/byok/store";
import { testConnection } from "@/lib/byok/test-connection";
import { isPrivateOrLocalBaseUrl } from "@/lib/byok/host";
import { isAllowedBaseUrl, testConnectionSchema } from "@/lib/byok/validate";
import type { ProviderProtocol } from "@/lib/byok/types";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = testConnectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues.map((i) => i.message).join(" / ") },
      { status: 400 },
    );
  }
  const input = parsed.data;
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json({ ok: false, message: "ログインが必要です" }, { status: 401 });
  }

  let target: {
    baseUrl: string;
    model: string;
    protocol: ProviderProtocol;
    apiKey: string;
  };

  if (input.id) {
    const stored = await getProviderWithKey(userId, input.id);
    if (!stored) {
      return NextResponse.json({ ok: false, message: "プロバイダーが見つかりません" }, { status: 404 });
    }
    target = {
      baseUrl: input.baseUrl ?? stored.baseUrl,
      model: input.model ?? stored.model,
      protocol: input.protocol ?? stored.protocol,
      apiKey: input.apiKey ?? stored.apiKey,
    };
  } else {
    if (!input.baseUrl || !input.model || !input.apiKey) {
      return NextResponse.json(
        { ok: false, message: "baseUrl / model / apiKey が必要です" },
        { status: 400 },
      );
    }
    target = {
      baseUrl: input.baseUrl,
      model: input.model,
      protocol: input.protocol ?? "openai_chat",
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
      },
      { status: 400 },
    );
  }
  if (!isAllowedBaseUrl(target.baseUrl)) {
    return NextResponse.json(
      { ok: false, message: "base URL が許可されていません" },
      { status: 400 },
    );
  }

  const result = await testConnection(target);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
