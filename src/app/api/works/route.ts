import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { createWork, listWorks } from "@/lib/works/store";

const CreateWorkSchema = z.object({
  title: z.string().min(1).max(200),
  author: z.string().max(200).optional(),
});

export async function GET() {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  try {
    return NextResponse.json({ works: await listWorks(auth.userId) });
  } catch (e) {
    return errorResponse(e, 500);
  }
}

export async function POST(request: Request) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const parsed = CreateWorkSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "タイトルは必須です" }, { status: 400 });
  }
  try {
    const work = await createWork(auth.userId, parsed.data);
    return NextResponse.json({ work });
  } catch (e) {
    return errorResponse(e);
  }
}
