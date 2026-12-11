"use client";

import { useCallback, useEffect, useState } from "react";

const inputClass =
  "mt-1 w-full border border-neutral-700 bg-neutral-800 px-2.5 py-2 text-sm text-neutral-100 outline-none transition-colors focus:border-emerald-600";

const buttonClass =
  "mt-3 border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 transition-colors hover:bg-neutral-800 disabled:opacity-50";

/** パスワードの設定・変更。パスキーのみのユーザーが後から追加する導線も兼ねる。 */
export function PasswordSettings() {
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const fetchStatus = useCallback(async (): Promise<boolean | null> => {
    try {
      const res = await fetch("/api/password/status", { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as { hasPassword?: boolean };
      return data.hasPassword === true;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    void (async () => {
      setHasPassword(await fetchStatus());
    })();
  }, [fetchStatus]);

  const save = async (): Promise<void> => {
    setError(null);
    setDone(false);
    if (hasPassword && currentPassword === "") {
      setError("現在のパスワードを入力してください");
      return;
    }
    if (newPassword !== confirmation) {
      setError("確認用のパスワードが一致しません");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/password/change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: currentPassword || undefined,
          newPassword,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "パスワードの保存に失敗しました");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");
      setDone(true);
      setHasPassword(await fetchStatus());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="border border-neutral-800 bg-neutral-900/60 p-4">
      <h2 className="text-sm font-semibold">パスワード</h2>
      <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
        パスキーが使えない端末でも、メールアドレスとパスワードでログインできるようにします。
      </p>
      <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
        ここで設定したパスワードは、パスキーを登録していない他の端末からもログインに使えます。
      </p>
      {error !== null && (
        <p className="mt-3 border border-red-900/40 bg-red-950/20 px-3 py-2 text-[11px] text-red-400">
          {error}
        </p>
      )}
      {done && (
        <p className="mt-3 border border-emerald-900/40 bg-emerald-950/20 px-3 py-2 text-[11px] text-emerald-400">
          パスワードを保存しました。
        </p>
      )}
      {hasPassword === null ? (
        <p className="mt-3 text-[10px] text-neutral-500">読み込み中…</p>
      ) : (
        <>
          {hasPassword && (
            <label className="mt-3 block text-[11px] text-neutral-500">
              現在のパスワード
              <input
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className={inputClass}
              />
            </label>
          )}
          <label className="mt-3 block text-[11px] text-neutral-500">
            {hasPassword ? "新しいパスワード" : "パスワード"}
            <input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="mt-3 block text-[11px] text-neutral-500">
            確認のためもう一度入力
            <input
              type="password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              className={inputClass}
            />
          </label>
          <button type="button" onClick={save} disabled={busy} className={buttonClass}>
            {hasPassword ? "パスワードを変更" : "パスワードを設定"}
          </button>
          <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
            8文字以上で入力してください。メールアドレスと同じ文字列は使えません。
          </p>
        </>
      )}
    </section>
  );
}
