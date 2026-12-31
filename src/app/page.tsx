import type { CSSProperties } from "react";
import Link from "next/link";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";

export const metadata = {
  description:
    "AIはエディタの中で直接動く小説執筆エディタ。設定資料は貼ればAIが人物・用語・年表に分け、本文の設定矛盾をAIが拾う。キャラクター同士の会話シミュレーション、縦書き・段組のレイアウト編集と着せ替え。書いた原稿はカクヨム記法・なろう記法等で書き出して投稿先へ。",
  alternates: { canonical: "/" },
};

// サイト名「Novellm」が検索エンジンに正しく伝わるよう、WebSite と
// WebApplication を @id で連携させて出す（Google のサイト名表示は WebSite の
// name が主な手がかりになる）。
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": "https://novellm.mct-official.com/#website",
      name: "Novellm",
      alternateName: "Novellm — AIがエディタの中で動く小説執筆エディタ",
      url: "https://novellm.mct-official.com/",
      inLanguage: "ja",
    },
    {
      "@type": "WebApplication",
      "@id": "https://novellm.mct-official.com/#app",
      name: "Novellm",
      alternateName: "Novellm — AIがエディタの中で動く小説執筆エディタ",
      url: "https://novellm.mct-official.com",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      inLanguage: "ja",
      isPartOf: { "@id": "https://novellm.mct-official.com/#website" },
      description:
        "AIがエディタの中で動く小説執筆エディタ。AIはエディタの中で本文と設定を知った状態で動き、設定資料の振り分け、設定矛盾のチェック、キャラクター同士の会話シミュレーションを行う。レイアウト編集と着せ替え、制作記録に基づくAI生成度の判定つき。",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "JPY",
        url: "https://novellm.mct-official.com/pricing",
      },
    },
  ],
};

// アプリ版の最新リリース。新しい版を出したらここだけ直す。
const APP_RELEASE = {
  version: "v0.4.1",
  page: "https://github.com/tatudrag0n/novellm-app/releases/tag/v0.4.1",
  windowsSetup:
    "https://github.com/tatudrag0n/novellm-app/releases/download/v0.4.1/Novellm-v0.4.1-windows-setup.exe",
  windowsPortable:
    "https://github.com/tatudrag0n/novellm-app/releases/download/v0.4.1/Novellm-v0.4.1-windows-portable.exe",
  linuxAppImage:
    "https://github.com/tatudrag0n/novellm-app/releases/download/v0.4.1/Novellm-v0.4.1-linux-x86_64.AppImage",
};

const WRITE_FEATURES = [
  {
    title: "AIはエディタの中で動く",
    body: "外のチャットで生成して貼り付けるのとは違う。本文も人物も設定も知った状態で、校正も生成も整理も作品の画面から直接頼める。ルビ・圏点対応の本文に、入力が止まって約2秒で自動保存。",
  },
  {
    title: "引っ越しは、設定資料を貼るだけ",
    body: "手元の人物メモや世界観の走り書きを貼れば、AIが人物・用語・年表・表現の4種に分けてくれる。確認してからまとめて保存。書き出しはMarkdown・平文・カクヨム記法・なろう記法、履歴は10分間隔で残って前の版に戻せる。入るのも出るのも、閉じ込めない。",
  },
  {
    title: "設定の矛盾を減らす",
    body: "誤字や表記ゆれだけでなく、人物・用語・年表と照らして本文の矛盾をAIが指摘する。直すかどうかは1件ずつ決め、採用した分だけが本文に反映される。",
  },
  {
    title: "キャラクター同士に話させる",
    body: "人物設定をもとに、登場人物同士の会話をAIがセリフ形式で生成する対話シミュレーション。口調や関係性の確認、場面の下書きに。結果はセッションとして残り、設定資料へ保存もできる。",
  },
  {
    title: "書き場は、自分の好みに",
    body: "縦書き・字詰め・余白・段組まで組めるレイアウト編集。サイトの見た目は着せ替え10種（紙色・文庫・桜・森・雪・夜空・猫・海・装丁の通常9種に、ベータ期間中の登録で使える限定テーマ「ベータ」を加えた10種。枠の形や装飾も変わる）とフォント7種（端末フォント3種＋Webフォント4種）で変えられる。",
  },
  {
    title: "AI生成度は、記録で判定する",
    body: "文章を読んで当てる推定ではなく、Novellm内の制作記録と本文ハッシュで固定する判定。ただし正確なのは、エディタ内だけで編集された本文。外からコピペした文章が混ざると、その分の正確性は落ちる。その前提ごと表示する。",
  },
];

const EXPORT_FEATURES = [
  {
    title: "書き出しは投稿先の記法で",
    body: "Markdown・平文に加えて、カクヨム記法・なろう記法で書き出せる。ルビや圏点は記法に変換されるので、投稿先へ貼るだけ。Novellm自体は投稿サイトではなく、書く場所に徹する。",
  },
  {
    title: "他サイトの原稿も取り込める",
    body: "バックアップZIPを取り込めば、話の並びごと原稿として入る。設定資料は貼ればAIが人物・用語・年表・表現に振り分ける。",
  },
  {
    title: "履歴から前の版に戻せる",
    body: "本文の履歴は10分間隔で残る。書き直して駄目だったら、前の版に戻せる。",
  },
  {
    title: "原稿は自分のもの",
    body: "作品は非公開の原稿として保存され、他の利用者には見えない。書き出しでいつでも持ち出せる。",
  },
];

function SectionHeading({
  label,
  title,
  body,
}: {
  label: string;
  title: string;
  body: string;
}) {
  return (
    <div>
      <p className="text-[11px] tracking-[0.2em] text-emerald-400">{label}</p>
      <h2 className="mt-1 text-xl font-bold">{title}</h2>
      <p className="mt-1 text-xs leading-relaxed text-neutral-400">{body}</p>
    </div>
  );
}

function FeatureGrid({ items }: { items: { title: string; body: string }[] }) {
  return (
    <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((f, i) => (
        <div
          key={f.title}
          data-reveal
          style={{ "--reveal-delay": `${Math.min(i, 5) * 60}ms` } as CSSProperties}
          className="motion-card min-w-0 border border-neutral-800 bg-neutral-900/60 p-4"
        >
          <h3 className="text-sm font-semibold">{f.title}</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">{f.body}</p>
        </div>
      ))}
    </div>
  );
}

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-6 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <PublicHeader />

      <section className="motion-hero py-14 text-center sm:py-20">
        <p className="text-[11px] tracking-[0.2em] text-emerald-400">
          ベータ版公開中
        </p>
        <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">
          AIがエディタの中で動く
          <br />
          小説執筆エディタ
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-neutral-400">
          AIは、エディタの中で直接動く。
          本文も設定も知った状態で校正し、矛盾を拾い、キャラクター同士の会話まで試せる。
          書き場のレイアウトも見た目も、自分の好みに合わせられる。
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <a
            href={APP_RELEASE.windowsSetup}
            className="motion-press bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500"
          >
            Windows版をダウンロード
          </a>
          <Link
            href="/signin"
            className="motion-press border border-neutral-700 bg-neutral-900 px-5 py-2.5 text-sm text-neutral-300 transition-colors hover:bg-neutral-800"
          >
            Web版で始める
          </Link>
          <Link
            href="/pricing"
            className="motion-press border border-neutral-700 bg-neutral-900 px-5 py-2.5 text-sm text-neutral-300 transition-colors hover:bg-neutral-800"
          >
            料金を見る
          </Link>
        </div>
        <p className="mt-3 text-[10px] text-neutral-500">
          アプリ版 {APP_RELEASE.version}
          はインストーラ2.4MB。Web版と同じエディタがオフラインで動き、原稿は端末の中に保存される。
          <a href={APP_RELEASE.windowsPortable} className="underline hover:text-neutral-300">
            ポータブル版
          </a>
          と
          <a href={APP_RELEASE.linuxAppImage} className="underline hover:text-neutral-300">
            Linux版
          </a>
          、過去の版は
          <a href={APP_RELEASE.page} className="underline hover:text-neutral-300">
            リリースページ
          </a>
          から。
        </p>
        <p className="mt-2 text-[10px] text-neutral-500">
          Web版はベータ参加者募集中。無料プランはカード登録なし。ログインはパスキーか、メールアドレスとパスワードで。
        </p>
        <p className="mt-2 text-xs text-neutral-400">
          投稿サイトではない。書いた原稿はカクヨム記法・なろう記法で書き出して、投稿先へ持っていく。
        </p>
      </section>

      <section className="pb-16">
        <figure data-reveal className="motion-card border border-neutral-800 bg-neutral-900/60 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/editor.webp"
            alt="Novellm の執筆画面。ルビ付きの本文エディタと、左下に AI生成度メーターが表示されている"
            width={2880}
            height={1800}
            className="h-auto w-full"
          />
          <figcaption className="px-2 py-2 text-center text-[11px] text-neutral-500">
            実際の執筆画面。ルビ付き本文の左下に、制作記録から計算するAI生成度メーターが出る。
          </figcaption>
        </figure>
      </section>

      <section className="pb-16">
        <SectionHeading
          label="執筆"
          title="AIが、エディタの中にいる"
          body="外のチャットと本文を行き来しない。設定も人物も知った状態でAIが動き、書き場の見た目まで自分に合わせられる。"
        />
        <FeatureGrid items={WRITE_FEATURES} />
      </section>

      <section className="pb-16">
        <SectionHeading
          label="書き出し"
          title="書いたら、投稿先へ持っていく"
          body="Novellmは書く場所。公開や読者とのやり取りはカクヨム等の投稿サイト側で、そのための書き出しと取り込みを用意している。"
        />
        <FeatureGrid items={EXPORT_FEATURES} />
      </section>

      <section className="pb-16">
        <SectionHeading
          label="来歴"
          title="AI生成度は、推定ではなく記録"
          body="外から文章を読んで当てる判定ではない。Novellmの中で、いつ、どの部分にAIを使ったかを記録し、本文と照らして内訳を出す。正確に判定できるのは、エディタ内だけで編集された本文で、外からコピペした文章が混ざると正確性は落ちる。その前提ごと表示する。"
        />
      </section>

      <section data-reveal className="mb-12 border border-neutral-800 bg-neutral-900/40 p-6 text-center">
        <h2 className="text-sm font-semibold">AIの請求は、Novellmを通らない</h2>
        <p className="mx-auto mt-1 max-w-2xl text-[11px] leading-relaxed text-neutral-400">
          BYOKで使う本文と設定は、登録したプロバイダーへ直接送られる。払うのは各社の利用料だけで、Novellmが上乗せして売ることはない。
          ベータ期間中はこのBYOKのみで、APIキー不要の運営AIは提供していない。その代わりベータ期間中は、設定集・AI自動振り分け、AI本文生成、画像生成まで、BYOKでほぼ全機能が無料プランのまま使える（有料プランは準備中）。詳しくは料金ページへ。
        </p>
      </section>

      <PublicFooter />
    </div>
  );
}
