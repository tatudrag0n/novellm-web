import Link from "next/link";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { LEGAL_CONFIG } from "@/lib/legal/config";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

export const metadata = {
  title: "お問い合わせ",
  description: "Novellm へのお問い合わせ。ご意見・ご不具合の報告・その他のご連絡はこちらから。",
  alternates: { canonical: "/contact" },
};

const CATEGORIES: Array<{ title: string; body: string }> = [
  {
    title: "不具合の報告",
    body: "発生した操作・画面・エラー表示と、お使いのブラウザ・端末の種類を添えてお知らせください。",
  },
  {
    title: "ご意見・ご要望",
    body: "追加してほしい機能や改善案を歓迎します。実装予定はヘルプと料金ページで案内しています。",
  },
  {
    title: "料金・契約について",
    body: "解約や返金の方針はヘルプに記載しています。個別の契約内容については登録中のメールアドレスをお知らせください。",
  },
  {
    title: "その他",
    body: "取材・その他のご連絡もこちらのメールアドレスで受け付けています。",
  },
];

export default function ContactPage() {
  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-10">
      <header className="flex flex-wrap items-center gap-3">
        <Link href="/" className="flex items-center gap-2">
          <BrandLogo className="h-8 w-auto" />
        </Link>
        <Link
          href="/signin"
          className="ml-auto bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
        >
          ログイン / 新規登録
        </Link>
        <ThemeToggle />
      </header>

      <div className="mt-10 text-center">
        <h1 className="text-2xl font-bold">お問い合わせ</h1>
        <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-neutral-400">
          Novellm へのご連絡はメールで受け付けています。不具合の報告の際は、
          状況が分かる情報を添えていただけると対応が早くなります。
        </p>
      </div>

      <section className="mt-8 border border-neutral-800 bg-neutral-900/60 p-5 text-center">
        <h2 className="text-[11px] text-neutral-500">メールアドレス</h2>
        {LEGAL_CONFIG.email.trim() !== "" ? (
          <a
            href={`mailto:${LEGAL_CONFIG.email}`}
            className="mt-1 inline-block text-lg font-semibold text-emerald-400 hover:underline"
          >
            {LEGAL_CONFIG.email}
          </a>
        ) : (
          <p className="mt-1 text-sm text-neutral-400">
            現在、メールアドレスを準備中です。公開まで今しばらくお待ちください。
          </p>
        )}
      </section>

      <section className="mt-8 grid gap-3 sm:grid-cols-2">
        {CATEGORIES.map((c) => (
          <div key={c.title} className="border border-neutral-800 bg-neutral-900/60 p-4">
            <h2 className="text-sm font-semibold">{c.title}</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">{c.body}</p>
          </div>
        ))}
      </section>

      <section className="mt-8 border border-neutral-800 bg-neutral-900/40 p-4">
        <h2 className="text-sm font-semibold">お問い合わせの前に</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">
          使い方や料金に関する質問は、
          <Link href="/help" className="text-emerald-400 hover:underline">
            ヘルプ
          </Link>
          にまとめています。まずこちらで解決する場合があります。
        </p>
      </section>

      <div className="mt-10 flex flex-wrap justify-center gap-4 border-t border-neutral-800 pt-4 text-[10px] text-neutral-600">
        <Link href="/terms" className="hover:text-neutral-300">
          利用規約
        </Link>
        <Link href="/privacy" className="hover:text-neutral-300">
          プライバシーポリシー
        </Link>
        <Link href="/legal" className="hover:text-neutral-300">
          特定商取引法に基づく表記
        </Link>
        <Link href="/help" className="hover:text-neutral-300">
          ヘルプ
        </Link>
      </div>
    </div>
  );
}
