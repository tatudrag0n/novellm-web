import { NextResponse } from "next/server";
import { errorResponse, getUserIdOr401 } from "@/lib/api-helpers";
import {
  countUnreadNotifications,
  listNotifications,
  markAllNotificationsRead,
} from "@/lib/social/store";

export async function GET() {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  try {
    const [items, unread] = await Promise.all([
      listNotifications(auth.userId),
      countUnreadNotifications(auth.userId),
    ]);
    return NextResponse.json({ items, unread });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST() {
  const auth = await getUserIdOr401();
  if ("response" in auth) return auth.response;
  try {
    await markAllNotificationsRead(auth.userId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
