"use client";

import { useCallback, useEffect, useState } from "react";
import { startRegistration } from "@simplewebauthn/browser";
import {
  detectPasskeyBlocker,
  serverErrorMessage,
} from "@/lib/passkey/client";
import { passkeyErrorMessage } from "@/lib/passkey/messages";

interface CredentialSummary {
  id: string;
  createdAt: string;
  transports: string[];
}

function downloadText(content: string, filename: string): void {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function PasskeySettings() {
  const [remaining, setRemaining] = useState<number | null>(null);
  const [credentials, setCredentials] = useState<CredentialSummary[]>([]);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async (): Promise<void> => {
    const res = await fetch("/api/passkey/recovery/status", { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as {
      remaining: number;
      credentials: CredentialSummary[];
    };
    setRemaining(data.remaining);
    setCredentials(data.credentials);
  }, []);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/passkey/recovery/status", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        remaining: number;
        credentials: CredentialSummary[];
      };
      setRemaining(data.remaining);
      setCredentials(data.credentials);
    })();
  }, []);

  const generate = async (): Promise<void> => {
    if (
      remaining !== null &&
      remaining > 0 &&
      !confirm("新しい復旧コードを発行すると、以前のコードはすべて無効になります。よろしいですか?")
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const res = await fetch("/api/passkey/recovery/generate", { method: "POST" });
      const data = (await res.json()) as { codes?: string[]; error?: string };
      if (!res.ok || !data.codes) throw new Error(data.error ?? "発行に失敗しました");
      setCodes(data.codes);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const addPasskey = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const optRes = await fetch("/api/passkey/add/options", { method: "POST" });
      const options = (await optRes.json()) as Record<string, unknown> & { error?: string };
      if (!optRes.ok) throw new Error(serverErrorMessage(options, "パスキー追加を開始できませんでした"));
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
      const data = (await verRes.json()) as { ok?: boolean; error?: string };
      if (!verRes.ok || !data.ok) {
        throw new Error(serverErrorMessage(data, "パスキーの追加に失敗しました"));
      }
      await refresh();
    } catch (e) {
      setError(passkeyErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async (): Promise<void> => {
    if (newPassword.length < 8) {
      setError("パスワードは 8 文字以上で入力してください");
      return;
    }
    setBusy(true);
    setError(null);
    setPasswordSaved(false);
    try {
      const res = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: newPassword }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "保存に失敗しました");
      setNewPassword("");
      setPasswordSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (credential: CredentialSummary): Promise<void> => {
    if (!confirm("このパスキーを削除しますか?この端末ではログインできなくなります。")) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/passkey/credentials/${credential.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "削除に失敗しました");
      }
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copyCodes = async (): Promise<void> => {
    if (!codes) return;
    await navigator.clipboard.writeText(codes.join("\n"));
    setCopied(true);
  };

  return (
    <div className="space-y-4">
      {error && (
        <p className="border border-red-900/40 bg-red-950/20 px-3 py-2 text-[11px] text-red-400">
          {error}
        </p>
      )}

      <section className="border border-neutral-800 bg-neutral-900/60 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold">パスキー</h2>
          <span className="bg-neutral-800 px-2 py-0.5 text-[10px] text-neutral-400">
            {credentials.length} 件
          </span>
          <button
            type="button"
            onClick={() => void addPasskey()}
            disabled={busy}
            className="ml-auto bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-700"
          >
            {busy ? "処理中…" : "この端末のパスキーを追加"}
          </button>
        </div>
        <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
          スマホで作ったパスキーでも、ログイン中なら PC など別の端末用のパスキーをここから追加できます。追加しても既存のパスキーは使えます。
        </p>
        <ul className="mt-3 space-y-1.5">
          {credentials.map((c) => (
            <li
              key={c.id}
              className="flex items-center gap-2 border border-neutral-800 bg-neutral-950/40 px-3 py-2"
            >
              <span className="min-w-0 flex-1 truncate text-[11px] text-neutral-300">
                {new Date(c.createdAt).toLocaleString("ja-JP")} に登録
              </span>
              <button
                type="button"
                onClick={() => void remove(c)}
                disabled={busy || credentials.length <= 1}
                className="shrink-0 px-2 py-0.5 text-[10px] text-red-400 transition-colors hover:bg-red-950/40 disabled:text-neutral-600"
              >
                削除
              </button>
            </li>
          ))}
          {credentials.length === 0 && (
            <li className="border border-dashed border-neutral-700 px-3 py-4 text-center text-[11px] text-neutral-500">
              パスキーがありません。
            </li>
          )}
        </ul>
      </section>

      <section className="border border-neutral-800 bg-neutral-900/60 p-4">
        <h2 className="text-sm font-semibold">パスワードログイン</h2>
        <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
          メールアドレスとパスワードを設定すると、生体認証や画面ロックのない端末でもログインできます。ログイン画面の「パスワード」タブから使います。
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            type="password"
            value={newPassword}
            onChange={(e) => {
              setNewPassword(e.target.value);
              setPasswordSaved(false);
            }}
            placeholder="8 文字以上"
            autoComplete="new-password"
            className="min-w-0 flex-1 border border-neutral-700 bg-neutral-800 px-2.5 py-2 text-sm text-neutral-100 outline-none transition-colors focus:border-emerald-600"
          />
          <button
            type="button"
            onClick={() => void savePassword()}
            disabled={busy || newPassword.length < 8}
            className="bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-700"
          >
            {busy ? "保存中…" : "パスワードを設定"}
          </button>
        </div>
        {passwordSaved && (
          <p className="mt-2 text-[10px] text-emerald-400">パスワードを保存しました。</p>
        )}
      </section>

      <section className="border border-neutral-800 bg-neutral-900/60 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold">復旧コード</h2>
          <span className="bg-neutral-800 px-2 py-0.5 text-[10px] text-neutral-400">
            残り {remaining ?? "-"} 件
          </span>
          <button
            type="button"
            onClick={() => void generate()}
            disabled={busy}
            className="ml-auto bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-emerald-500 disabled:bg-neutral-700"
          >
            {busy ? "発行中…" : "復旧コードを発行"}
          </button>
        </div>
        <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
          端末を失ったときに、パスキーを再登録するためのコードです。1
          回だけ使えます。発行すると以前のコードはすべて無効になります。
        </p>

        {codes && (
          <div className="mt-3 border border-amber-800/60 bg-amber-950/10 p-3">
            <p className="text-[11px] font-medium text-amber-300">
              このコードは一度しか表示されません。安全な場所に保存してください。
            </p>
            <pre className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-[12px] tracking-wider text-neutral-100">
              {codes.map((c) => (
                <span key={c}>{c}</span>
              ))}
            </pre>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => void copyCodes()}
                className="bg-neutral-800 px-3 py-1 text-[10px] text-neutral-200 transition-colors hover:bg-neutral-700"
              >
                {copied ? "コピーしました" : "コピー"}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadText(
                    `Novellm 復旧コード\n\n${codes.join("\n")}\n\n各コードは 1 回だけ使えます。\n`,
                    "novellm-recovery-codes.txt",
                  )
                }
                className="bg-neutral-800 px-3 py-1 text-[10px] text-neutral-200 transition-colors hover:bg-neutral-700"
              >
                ダウンロード
              </button>
            </div>
          </div>
        )}
      </section>

      <p className="text-[10px] leading-relaxed text-neutral-600">
        復旧コードを使うと、既存のパスキーはすべて削除され、新しいパスキーに置き換わります。
        ログイン画面の「復旧」タブから手続きできます。
      </p>
    </div>
  );
}
