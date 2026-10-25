import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";

export async function GET() {
  const env = {
    authSecret: Boolean(process.env.AUTH_SECRET),
    googleOAuth: Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET),
    databaseUrl: Boolean(process.env.DATABASE_URL),
    byokMasterKey: Boolean(process.env.BYOK_MASTER_KEY),
  };
  try {
    const db = await getDb();
    await db.execute(sql`SELECT 1`);
    return NextResponse.json({ ok: true, env, db: "ok" });
  } catch (e) {
    return NextResponse.json(
      { ok: false, env, db: "error", error: (e as Error).message },
      { status: 500 },
    );
  }
}
