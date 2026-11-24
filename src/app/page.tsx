import Link from "next/link";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { AuthNav } from "@/components/layout/AuthNav";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

const FEATURES = [
  {
    title: "ルビ・圏点の本文エディタ",
    body: "日本語小説に必要なルビと圏点に対応。2 秒ごとの自動保存と履歴で、書きながら安心して進められます。",
  },
  {
    title: "人物・世界観・表現集",
    body: "人物プロフィール、用語集、年表、表現の引き出しを作品ごとに整理。書いた本文と設定を往復できます。",
  },
  {
    title: "設定集と AI 自動振り分け",
    body: "設定資料のテキストを投下すると、AI が人物・用語・年表・表現に分類。確認してからまとめて保存できます。",
  },
  {
    title: "AI 校正・設定チェック",
    body: "誤字・誤用・表記ゆれ・設定矛盾を指摘。採用すると本文に反映されます。",
  },
  {
    title: "BYOK で AI を選べる",
    body: "OpenCode Go / Sarashina / OpenAI / Anthropic / OpenRouter / LM Studio / Ollama を自分のキーで利用。",
  },
  {
    title: "エクスポート",
    body: "Markdown・平文・なろう記法で出力。書いたものを閉じ込めません。",
  },
  {
    title: "作品の公開",
    body: "書いた作品はそのまま公開して、組版やルビを保った読書ページで読んでもらえます。読むだけの利用も歓迎です。",
  },
  {
    title: "AI生成度の可視化と公開証明",
    body: "Novellm 内の制作記録から、人力・AI生成・貼り付けの割合を表示。公開時点の内訳と本文ハッシュを固定した証明ページで、誰でも検証できます。",
  },
];

export const metadata = {
  description:
    "ルビ・圏点の本文エディタ、人物設定、世界観、表現集、設定資料の AI 自動振り分けをひとつに。AI は BYOK で、使うモデルと費用を選べます。作品の公開と AI生成度の証明にも対応。",
  alternates: { canonical: "/" },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Novellm",
  url: "https://novellm.mct-official.com",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description:
    "日本語小説の執筆環境。ルビ・圏点の本文エディタ、人物設定、世界観、表現集、設定資料の AI 自動振り分けをひとつに。",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "JPY",
    url: "https://novellm.mct-official.com/pricing",
  },
};

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-6 py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <header className="flex flex-wrap items-center gap-3">
        <Link href="/" className="flex items-center gap-2">
          <BrandLogo className="h-8 w-auto" />
          
        </Link>
        <nav className="ml-auto flex flex-wrap items-center gap-1 text-xs">
          <Link
            href="/explore"
            className="px-2.5 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
          >
            公開作品
          </Link>
          <Link
            href="/pricing"
            className="px-2.5 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
          >
            料金
          </Link>
          <Link
            href="/help"
            className="px-2.5 py-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200"
          >
            ヘルプ
          </Link>
          <AuthNav />
          <ThemeToggle />
        </nav>
      </header>

      <section className="py-16 text-center sm:py-24">
        <p className="text-[11px] tracking-[0.2em] text-emerald-500">
          JAPANESE NOVEL WRITING
        </p>
        <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">
          書く・整える・溜めるを、
          <br className="sm:hidden" />
          ひとつに。
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-neutral-400">
          ルビと圏点の本文エディタ、人物設定、世界観、表現集。
          設定資料は AI が自動で振り分けます。AI は BYOK
          なので、使うモデルと費用はあなたが選べます。
          書いた作品はそのまま公開でき、AI生成度の内訳も証明つきで示せます。
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            href="/signin"
            className="bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500"
          >
            無料で始める
          </Link>
          <Link
            href="/pricing"
            className="border border-neutral-700 bg-neutral-900 px-5 py-2.5 text-sm text-neutral-300 transition-colors hover:bg-neutral-800"
          >
            料金を見る
          </Link>
        </div>
        <p className="mt-3 text-[10px] text-neutral-600">
          パスキーでログイン。クレジットカード不要で無料プランから。
        </p>
        <p className="mt-2 text-xs text-neutral-400">
          読むだけなら{" "}
          <Link href="/explore" className="text-emerald-400 hover:underline">
            公開作品を見る →
          </Link>
        </p>
      </section>

      <section className="pb-14">
        <figure className="border border-neutral-800 bg-neutral-900/60 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/editor.webp"
            alt="Novellm の執筆画面。ルビ付きの本文エディタと、左下に AI生成度メーターが表示されている"
            width={2880}
            height={1800}
            className="h-auto w-full"
          />
          <figcaption className="px-2 py-2 text-center text-[11px] text-neutral-500">
            執筆画面：ルビ・圏点対応の本文エディタ。左下には制作記録から算出する
            AI生成度メーターを常時表示します。
          </figcaption>
        </figure>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f) => (
          <div
            key={f.title}
            className="border border-neutral-800 bg-neutral-900/60 p-4"
          >
            <h2 className="text-sm font-semibold">{f.title}</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">{f.body}</p>
          </div>
        ))}
      </section>

      <section className="mt-12 grid gap-3 sm:grid-cols-2">
        <figure className="border border-neutral-800 bg-neutral-900/60 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/work.webp"
            alt="公開作品ページ。AI生成度の内訳バーと証明へのリンクが表示されている"
            width={2880}
            height={1800}
            loading="lazy"
            className="h-auto w-full"
          />
          <figcaption className="px-2 py-2 text-center text-[11px] text-neutral-500">
            公開作品ページ：AI生成度の内訳を読者にそのまま示せます。
          </figcaption>
        </figure>
        <figure className="border border-neutral-800 bg-neutral-900/60 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/verify.webp"
            alt="公開証明ページ。AI生成度の内訳、本文ハッシュ、公開日時が表示されている"
            width={2880}
            height={1800}
            loading="lazy"
            className="h-auto w-full"
          />
          <figcaption className="px-2 py-2 text-center text-[11px] text-neutral-500">
            公開証明ページ：公開時点の内訳と本文ハッシュを、誰でも検証できます。
          </figcaption>
        </figure>
      </section>

      <section className="mt-12 border border-neutral-800 bg-neutral-900/40 p-6 text-center">
        <h2 className="text-sm font-semibold">AI の費用は、あなたのキーで。</h2>
        <p className="mx-auto mt-1 max-w-2xl text-[11px] leading-relaxed text-neutral-400">
          本文や設定は、あなたが登録した AI プロバイダーへ送信されます。
          運営が AI を再販することはありません。使った分だけ、プロバイダーとの契約に従って支払います。
        </p>
      </section>

      <footer className="mt-auto flex flex-wrap items-center gap-4 border-t border-neutral-800 pt-4 text-[10px] text-neutral-600">
        <span>© Novellm</span>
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
        <Link href="/contact" className="hover:text-neutral-300">
          お問い合わせ
        </Link>
      </footer>
    </div>
  );
}
