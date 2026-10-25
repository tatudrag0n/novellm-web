"use client";

import Link from "next/link";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

type Mode = "login" | "register";

const inputClass =
  "mt-1 w-full rounded-md border border-neutral-700 bg-neutral-800 px-2.5 py-2 text-sm text-neutral-100 outline-none transition-colors focus:border-emerald-600";

export default function SignInPage() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const login = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const optRes = await fetch("/api/passkey/login/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() || undefined }),
      });
      const options = (await optRes.json()) as Record<string, unknown> & { error?: string };
      if (!optRes.ok) throw new Error(options.error ?? "ログインを開始できませんでした");

      const assertion = await startAuthentication({
        optionsJSON: options as unknown as Parameters<
          typeof startAuthentication
        >[0]["optionsJSON"],
      });
      const verRes = await fetch("/api/passkey/login/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: assertion }),
      });
      const data = (await verRes.json()) as { loginToken?: string; error?: string };
      if (!verRes.ok || !data.loginToken) throw new Error(data.error ?? "認証に失敗しました");
      await signIn("passkey", { loginToken: data.loginToken, redirectTo: "/works" });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const register = async (): Promise<void> => {
    if (email.trim() === "") {
      setError("メールアドレスを入力してください");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const optRes = await fetch("/api/passkey/register/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), name: name.trim() || undefined }),
      });
      const options = (await optRes.json()) as Record<string, unknown> & { error?: string };
      if (!optRes.ok) throw new Error(options.error ?? "登録を開始できませんでした");

      const credential = await startRegistration({
        optionsJSON: options as unknown as Parameters<
          typeof startRegistration
        >[0]["optionsJSON"],
      });
      const verRes = await fetch("/api/passkey/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential }),
      });
      const data = (await verRes.json()) as { loginToken?: string; error?: string };
      if (!verRes.ok || !data.loginToken) throw new Error(data.error ?? "登録に失敗しました");
      await signIn("passkey", { loginToken: data.loginToken, redirectTo: "/works" });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-16">
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-gradient-to-br from-emerald-400 to-emerald-600 text-sm font-bold text-white">
          N
        </div>
        <h1 className="text-xl font-semibold">Novellm にログイン</h1>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-neutral-500">
        パスキー(生体認証・PIN)でログインします。パスワードは不要です。
      </p>

      <div className="mt-5 flex rounded-lg border border-neutral-800 bg-neutral-900/50 p-1">
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setError(null);
          }}
          className={`flex-1 rounded-md px-3 py-1.5 text-xs transition-colors ${
            mode === "login"
              ? "bg-emerald-600 font-medium text-white"
              : "text-neutral-400 hover:text-neutral-200"
          }`}
        >
          ログイン
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("register");
            setError(null);
          }}
          className={`flex-1 rounded-md px-3 py-1.5 text-xs transition-colors ${
            mode === "register"
              ? "bg-emerald-600 font-medium text-white"
              : "text-neutral-400 hover:text-neutral-200"
          }`}
        >
          新規登録
        </button>
      </div>

      <div className="mt-4 rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
        <label className="block text-[11px] text-neutral-500">
          メールアドレス{mode === "login" ? "(任意)" : ""}
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={inputClass}
            autoComplete="username webauthn"
          />
        </label>
        {mode === "login" && (
          <p className="mt-1 text-[10px] text-neutral-600">
            空欄のままでも、この端末に保存されたパスキーでログインできます。
          </p>
        )}
        {mode === "register" && (
          <label className="mt-3 block text-[11px] text-neutral-500">
            表示名(任意)
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例: 山田太郎"
              className={inputClass}
            />
          </label>
        )}

        <button
          type="button"
          onClick={() => void (mode === "login" ? login() : register())}
          disabled={busy}
          className="mt-4 w-full rounded-md bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-700"
        >
          {busy
            ? "処理中…"
            : mode === "login"
              ? "パスキーでログイン"
              : "パスキーを登録"}
        </button>

        {error && <p className="mt-3 text-[11px] text-red-400">{error}</p>}
      </div>

      <p className="mt-4 text-center text-[10px] leading-relaxed text-neutral-600">
        パスキーは端末の生体認証(指紋・顔)やPINで保護されます。
        秘密鍵がサーバーに送られることはありません。
      </p>

      <Link
        href="/"
        className="mt-6 text-center text-xs text-neutral-500 transition-colors hover:text-neutral-300"
      >
        ← トップに戻る
      </Link>
    </main>
  );
}
