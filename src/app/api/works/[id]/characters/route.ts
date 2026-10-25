import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { createCharacter, listCharacters } from "@/lib/characters/store";
import { characterInputSchema } from "@/lib/characters/validate";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    return NextResponse.json({ characters: await listCharacters(auth.userId, id) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const parsed = characterInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力が不正です(名前は必須)" }, { status: 400 });
  }
  try {
    const character = await createCharacter(auth.userId, id, parsed.data);
    return NextResponse.json({ character });
  } catch (e) {
    return errorResponse(e);
  }
}
