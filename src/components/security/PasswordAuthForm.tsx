"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";

type Mode = "login" | "register";

const inputClass =
  "mt-1 w-full border border-neutral-700 bg-neutral-800 px-2.5 py-2 text-sm text-neutral-100 outline-none transition-colors focus:border-emerald-600";

const submitClass =
  "mt-4 w-full bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-700 disabled:text-neutral-400";

/**
 * パスキーが使えない環境向けのログイン / 新規登録。
 * エラーはこのカード内に表示する（パスキー側のエラーと混ざらないように）。
 */
export function PasswordAuthForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordInput = useRef<HTMLInputElement>(null);

  const switchMode = (next: Mode): void => {
    setMode(next);
    setAgreed(false);
    setError(null);
  };

  const submit = async (): Promise<void> => {
    setError(null);
    if (email.trim() === "") {
      setError("メールアドレスを入力してください");
      return;
    }
    if (password === "") {
      setError("パスワードを入力してください");
      return;
    }
    if (mode === "register" && !agreed) {
      setError("利用規約とプライバシーポリシーへの同意と、18歳以上であること（未成年の場合は保護者の同意を得ていること）の確認が必要です");
      return;
    }
    setBusy(true);
    try {
      if (mode === "register") {
        const res = await fetch("/api/password/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: email.trim(),
            password,
            name: name.trim() || undefined,
            acceptedTerms: agreed,
            ageDeclared: agreed,
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          code?: string;
          mode?: string;
        };
        if (!res.ok) {
          if (data.code === "EMAIL_TAKEN") {
            // 行き止まりにしない: 入力を残したままログインへ切り替える
            setMode("login");
            setAgreed(false);
            const message =
              data.error ??
              "このメールアドレスは既に登録されています。ログインしてください。";
            setError(message);
            passwordInput.current?.focus();
            passwordInput.current?.select();
            return;
          }
          setError(data.error ?? "登録に失敗しました");
          return;
        }
      }
      const result = await signIn("password", {
        email: email.trim(),
        password,
        redirect: false,
      });
      if (result?.error) {
        setError("メールアドレスまたはパスワードが正しくありません");
        return;
      }
      router.push("/works");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 border border-neutral-800 bg-neutral-900/50 p-4">
      <h2 className="text-sm font-semibold">
        メールアドレスとパスワード
        <span className="ml-2 text-[10px] font-normal text-neutral-500">
          パスキーが使えない環境向け
        </span>
      </h2>
      <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
        パスキーが使えない端末でも登録・ログインできます。通常は上のパスキー（推奨）をご利用ください。
      </p>
      <div className="mt-3 flex border border-neutral-800 bg-neutral-900/50 p-1">
        {(["login", "register"] as const).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => switchMode(id)}
            className={`flex-1 px-3 py-1.5 text-xs transition-colors ${
              mode === id
                ? "bg-emerald-600 font-medium text-white"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            {id === "login" ? "ログイン" : "新規登録"}
          </button>
        ))}
      </div>
      <label className="mt-3 block text-[11px] text-neutral-500">
        メールアドレス
        <input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClass}
        />
      </label>
      <label className="mt-3 block text-[11px] text-neutral-500">
        パスワード
        <input
          ref={passwordInput}
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={inputClass}
        />
      </label>
      {mode === "register" && (
        <>
          <p className="mt-3 text-[10px] leading-relaxed text-neutral-500">
            既にアカウントをお持ちの場合は、パスキーでログインした端末の「設定 ›
            セキュリティ」からパスワードを追加できます。
          </p>
          <label className="mt-3 block text-[11px] text-neutral-500">
            表示名(任意)
            <input
              type="text"
              autoComplete="nickname"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="mt-3 flex items-start gap-2 text-[11px] text-neutral-400">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              利用規約とプライバシーポリシーに同意します。また、18歳以上であるか、
              未成年の場合は保護者の同意を得ています。
            </span>
          </label>
        </>
      )}
      <button type="button" onClick={submit} disabled={busy} className={submitClass}>
        {mode === "login" ? "ログイン" : "登録する"}
      </button>
      {error && <p className="mt-3 text-[11px] text-red-400">{error}</p>}
    </div>
  );
}
