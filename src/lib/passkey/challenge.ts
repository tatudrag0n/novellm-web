import { cookies } from "next/headers";

const COOKIE_NAME = "novellm_passkey_challenge";

export interface ChallengeData {
  challenge: string;
  userId: string;
  type: "registration" | "authentication" | "recovery";
}

export async function setChallengeCookie(data: ChallengeData): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_NAME, JSON.stringify(data), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 300,
  });
}

export async function readChallengeCookie(): Promise<ChallengeData | null> {
  const store = await cookies();
  const raw = store.get(COOKIE_NAME)?.value;
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ChallengeData;
  } catch {
    return null;
  }
}

export async function clearChallengeCookie(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}
