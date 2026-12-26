import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";

// 公開エンドポイントのため、環境変数の有無やDB状態の詳細は返さない。
// 稼働確認は ok の真偽とステータスコードのみで行う。
export async function GET() {
  try {
    const db = await getDb();
    await db.run(sql`SELECT 1`);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
