"use client";

import Link from "next/link";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { detectPasskeyBlocker, serverErrorMessage } from "@/lib/passkey/client";
import { passkeyErrorMessage } from "@/lib/passkey/messages";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { PasswordAuthForm } from "@/components/security/PasswordAuthForm";

type Mode = "login" | "register" | "recover";

const inputClass =
  "mt-1 w-full border border-neutral-700 bg-neutral-800 px-2.5 py-2 text-sm text-neutral-100 outline-none transition-colors focus:border-emerald-600";

const TABS: Array<{ id: Mode; label: string }> = [
  { id: "login", label: "ログイン" },
  { id: "register", label: "新規登録" },
  { id: "recover", label: "復旧" },
];

export default function SignInPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // すでにログイン済みなら作品一覧へ(戻る導線からログイン画面に来た場合の混乱を防ぐ)
  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ user?: unknown } | null>) : null))
      .then((data) => {
        if (!cancelled && data?.user) router.replace("/works");
      })
      .catch(() => {
        // セッション確認に失敗してもログイン操作は続行できる
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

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
      if (!optRes.ok) throw new Error(serverErrorMessage(options, "ログインを開始できませんでした"));
      const blocker = detectPasskeyBlocker(
        {
          isSecureContext: window.isSecureContext,
          hasPublicKeyCredential: "PublicKeyCredential" in window,
          hostname: window.location.hostname,
        },
        options,
      );
      if (blocker !== null) throw new Error(blocker);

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
      if (!verRes.ok || !data.loginToken) throw new Error(serverErrorMessage(data, "認証に失敗しました"));
      await signIn("passkey", { loginToken: data.loginToken, redirectTo: "/works" });
    } catch (e) {
      setError(passkeyErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const register = async (): Promise<void> => {
    if (email.trim() === "") {
      setError("メールアドレスを入力してください");
      return;
    }
    if (!agreed) {
      setError("利用規約とプライバシーポリシーへの同意と、18歳以上であること（未成年の場合は保護者の同意を得ていること）の確認が必要です");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const optRes = await fetch("/api/passkey/register/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          name: name.trim() || undefined,
          acceptedTerms: agreed,
          ageDeclared: agreed,
        }),
      });
      const options = (await optRes.json()) as Record<string, unknown> & { error?: string };
      if (!optRes.ok) throw new Error(serverErrorMessage(options, "登録を開始できませんでした"));
      const blocker = detectPasskeyBlocker(
        {
          isSecureContext: window.isSecureContext,
          hasPublicKeyCredential: "PublicKeyCredential" in window,
          hostname: window.location.hostname,
        },
        options,
      );
      if (blocker !== null) throw new Error(blocker);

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
      if (!verRes.ok || !data.loginToken) throw new Error(serverErrorMessage(data, "登録に失敗しました"));
      await signIn("passkey", { loginToken: data.loginToken, redirectTo: "/works" });
    } catch (e) {
      setError(passkeyErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const recover = async (): Promise<void> => {
    if (email.trim() === "" || code.trim() === "") {
      setError("メールアドレスと復旧コードを入力してください");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const verRes = await fetch("/api/passkey/recover/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code: code.trim() }),
      });
      const verified = (await verRes.json()) as { recoveryToken?: string; error?: string };
      if (!verRes.ok || !verified.recoveryToken) {
        throw new Error(serverErrorMessage(verified, "復旧コードを確認できませんでした"));
      }

      const optRes = await fetch("/api/passkey/recover/register/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recoveryToken: verified.recoveryToken }),
      });
      const options = (await optRes.json()) as Record<string, unknown> & { error?: string };
      if (!optRes.ok) throw new Error(serverErrorMessage(options, "再登録を開始できませんでした"));
      const blocker = detectPasskeyBlocker(
        {
          isSecureContext: window.isSecureContext,
          hasPublicKeyCredential: "PublicKeyCredential" in window,
          hostname: window.location.hostname,
        },
        options,
      );
      if (blocker !== null) throw new Error(blocker);

      const credential = await startRegistration({
        optionsJSON: options as unknown as Parameters<
          typeof startRegistration
        >[0]["optionsJSON"],
      });
      const regRes = await fetch("/api/passkey/recover/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recoveryToken: verified.recoveryToken, credential }),
      });
      const data = (await regRes.json()) as { loginToken?: string; error?: string };
      if (!regRes.ok || !data.loginToken) {
        throw new Error(serverErrorMessage(data, "パスキーの再登録に失敗しました"));
      }
      await signIn("passkey", { loginToken: data.loginToken, redirectTo: "/works" });
    } catch (e) {
      setError(passkeyErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = (): void => {
    if (mode === "login") void login();
    else if (mode === "register") void register();
    else void recover();
  };

  const headingSuffix =
    mode === "register" ? "に新規登録" : mode === "recover" ? "のパスキー復旧" : "にログイン";
  const headingLabel = `Novellm ${headingSuffix}`;
  const description =
    mode === "register"
      ? "パスキー(生体認証・PIN)で新規登録します。パスワードは不要です。"
      : mode === "recover"
        ? "復旧コードで本人確認し、新しいパスキーを登録します。"
        : "パスキー(生体認証・PIN)でログインします。パスワードは不要です。";

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-16">
      <div className="flex flex-wrap items-center gap-2.5">
        <BrandLogo className="h-8 w-auto" />
        <h1 aria-label={headingLabel} className="ml-1 text-xl font-semibold">{headingSuffix}</h1>
        <div className="ml-auto">
          <ThemeToggle />
        </div>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-neutral-500">{description}</p>

      <h2 className="mt-6 text-sm font-semibold">
        パスキー
        <span className="ml-2 bg-emerald-950 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
          推奨
        </span>
      </h2>
      <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
        指紋・顔認証・PINでログインする方式です。まずはこちらのタブを選んでください。
      </p>

      <div className="mt-3 flex border border-neutral-800 bg-neutral-900/50 p-1">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setMode(tab.id);
              setError(null);
            }}
            className={`flex-1 px-3 py-1.5 text-xs transition-colors ${
              mode === tab.id
                ? "bg-emerald-600 font-medium text-white"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mt-4 border border-neutral-800 bg-neutral-900/50 p-4">
        <label className="block text-[11px] text-neutral-500">
          メールアドレス{mode === "login" ? "(任意)" : ""}
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="例: you@example.com"
            className={inputClass}
            autoComplete="username webauthn"
          />
        </label>
        {mode === "login" && (
          <p className="mt-1 text-[10px] text-neutral-500">
            空欄のままでも、この端末に保存されたパスキーでログインできます。
          </p>
        )}
        {mode === "register" && (
          <>
            <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
              登録すると、この端末にパスキー(指紋・顔認証・PIN)を作成します。
              メールが送信されることはありません。
            </p>
            <label className="mt-3 block text-[11px] text-neutral-500">
              表示名(任意)
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例: 山田太郎"
                className={inputClass}
              />
            </label>
            <label className="mt-3 flex items-start gap-2 text-[10px] leading-relaxed text-neutral-400">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
              />
              <span>
                <Link href="/terms" className="text-emerald-400 hover:underline">
                  利用規約
                </Link>
                と
                <Link href="/privacy" className="text-emerald-400 hover:underline">
                  プライバシーポリシー
                </Link>
                に同意します。また、18歳以上であるか、未成年の場合は保護者の同意を
                得ています。
              </span>
            </label>
          </>
        )}
        {mode === "recover" && (
          <label className="mt-3 block text-[11px] text-neutral-500">
            復旧コード
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="ABCD-EFGH-JKLM"
              className={`${inputClass} font-mono tracking-wider`}
              autoComplete="one-time-code"
            />
          </label>
        )}

        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="mt-4 w-full bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-700 disabled:text-neutral-400"
        >
          {busy
            ? "処理中…"
            : mode === "login"
              ? "パスキーでログイン"
              : mode === "register"
                ? "パスキーを登録"
                : "復旧コードで確認"}
        </button>

        {error && <p className="mt-3 text-[11px] text-red-400">{error}</p>}
      </div>

      <PasswordAuthForm />

      {mode === "recover" ? (
        <p className="mt-4 text-center text-[10px] leading-relaxed text-neutral-500">
          復旧すると、このアカウントの既存のパスキーはすべて削除され、
          新しいパスキーに置き換わります。復旧コードはログイン後に
          「セキュリティ」から発行できます。
        </p>
      ) : (
        <p className="mt-4 text-center text-[10px] leading-relaxed text-neutral-500">
          パスキーは端末の生体認証(指紋・顔)やPINで保護されます。
          秘密鍵がサーバーに送られることはありません。
        </p>
      )}

      <Link
        href="/"
        className="mt-6 text-center text-xs text-neutral-500 transition-colors hover:text-neutral-300"
      >
        ← トップに戻る
      </Link>
    </main>
  );
}
