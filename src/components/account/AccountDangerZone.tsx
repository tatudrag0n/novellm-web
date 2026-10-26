"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";

export function AccountDangerZone({
  email,
  hasSubscription,
}: {
  email: string;
  hasSubscription: boolean;
}) {
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async (): Promise<void> => {
    if (confirmText !== "DELETE") {
      setError("確認のため DELETE と入力してください");
      return;
    }
    if (
      !confirm(
        "アカウントとすべての作品・設定・API キーを削除します。取り消せません。よろしいですか?",
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, confirm: "DELETE" }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "削除に失敗しました");
      await signOut({ redirectTo: "/" });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-red-900/50 bg-red-950/10 p-4">
      <h2 className="text-sm font-semibold text-red-300">アカウントを削除</h2>
      <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">
        作品・話・本文・人物設定・世界観・表現集・設定集・API
        キー・パスキー・復旧コードがすべて削除されます。取り消せません。
        {hasSubscription &&
          "有効なサブスクリプションは即時に解約され、日割りの返金は行いません。"}
      </p>
      <label className="mt-3 block text-[10px] text-neutral-500">
        確認のため <span className="font-mono text-neutral-300">DELETE</span> と入力
        <input
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          placeholder="DELETE"
          className="mt-1 w-full max-w-xs rounded-md border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-xs text-neutral-100 outline-none focus:border-red-700"
        />
      </label>
      <button
        type="button"
        onClick={() => void remove()}
        disabled={busy || confirmText !== "DELETE"}
        className="mt-3 rounded-md bg-red-700 px-3 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-red-600 disabled:bg-neutral-800 disabled:text-neutral-500"
      >
        {busy ? "削除中…" : "アカウントを削除する"}
      </button>
      {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}
    </section>
  );
}
