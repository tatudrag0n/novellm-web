import Link from "next/link";
import { signIn } from "@/auth";

export default function SignInPage() {
  const googleEnabled = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
  const devEnabled = process.env.NODE_ENV !== "production" || process.env.AUTH_DEV_LOGIN === "true";

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-16">
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-gradient-to-br from-emerald-400 to-emerald-600 text-sm font-bold text-white">
          N
        </div>
        <h1 className="text-xl font-semibold">Novellm にログイン</h1>
      </div>
      <p className="mt-2 text-xs text-neutral-500">
        作品の保存と AI プロバイダー設定のためにログインします。
      </p>

      <div className="mt-6 space-y-4">
        {googleEnabled && (
          <form
            action={async () => {
              "use server";
              await signIn("google", { redirectTo: "/settings/ai" });
            }}
          >
            <button
              type="submit"
              className="w-full rounded-md border border-neutral-700 bg-neutral-900 px-4 py-2.5 text-sm font-medium text-neutral-200 transition-colors hover:bg-neutral-800"
            >
              Google でログイン
            </button>
          </form>
        )}

        {devEnabled && (
          <form
            action={async (formData: FormData) => {
              "use server";
              await signIn("dev", {
                email: String(formData.get("email") ?? ""),
                password: String(formData.get("password") ?? ""),
                redirectTo: "/settings/ai",
              });
            }}
            className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-4"
          >
            <p className="text-xs font-semibold text-neutral-300">開発用ログイン</p>
            <p className="mt-0.5 text-[10px] text-neutral-500">
              本番では AUTH_DEV_LOGIN=true を明示しない限り無効です。
            </p>
            <label className="mt-3 block text-[11px] text-neutral-500">
              メールアドレス
              <input
                name="email"
                type="email"
                defaultValue="dev@novellm.local"
                className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-xs text-neutral-100 outline-none focus:border-emerald-600"
              />
            </label>
            <label className="mt-2 block text-[11px] text-neutral-500">
              パスワード
              <input
                name="password"
                type="password"
                defaultValue="dev"
                className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-xs text-neutral-100 outline-none focus:border-emerald-600"
              />
            </label>
            <button
              type="submit"
              className="mt-3 w-full rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500"
            >
              開発用ログイン
            </button>
          </form>
        )}

        {!googleEnabled && !devEnabled && (
          <p className="rounded-md border border-amber-900/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-300">
            ログイン方法が設定されていません。AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET を設定してください。
          </p>
        )}
      </div>

      <Link
        href="/"
        className="mt-6 text-center text-xs text-neutral-500 transition-colors hover:text-neutral-300"
      >
        ← トップに戻る
      </Link>
    </main>
  );
}
