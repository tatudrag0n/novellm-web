import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import { assertFeature } from "@/lib/billing/guard";
import { createSettingDocument, listSettingDocuments } from "@/lib/settings/store";
import { settingDocumentSchema } from "@/lib/settings/validate";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    return NextResponse.json({ documents: await listSettingDocuments(auth.userId, id) });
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
  const parsed = settingDocumentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "入力が不正です(タイトルは必須)" }, { status: 400 });
  }
  try {
    await assertFeature(auth.userId, "settings_library");
    const document = await createSettingDocument(auth.userId, id, parsed.data);
    return NextResponse.json({ document });
  } catch (e) {
    return errorResponse(e);
  }
}
