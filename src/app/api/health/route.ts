import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { expectedOrigin, rpId } from "@/lib/passkey/server";

export async function GET() {
  const env = {
    authSecret: Boolean(process.env.AUTH_SECRET),
    byokMasterKey: Boolean(process.env.BYOK_MASTER_KEY),
    passkeyRpId: rpId(),
    passkeyOrigin: expectedOrigin(),
  };
  try {
    const db = await getDb();
    await db.run(sql`SELECT 1`);
    return NextResponse.json({ ok: true, env, db: "ok" });
  } catch (e) {
    return NextResponse.json(
      { ok: false, env, db: "error", error: (e as Error).message },
      { status: 500 },
    );
  }
}
