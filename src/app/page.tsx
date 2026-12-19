import type { CSSProperties } from "react";
import Link from "next/link";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { ProvenanceBar } from "@/components/works/ProvenanceBar";
import { WorkCover } from "@/components/read/WorkCover";
import { getStatsForWorks } from "@/lib/social/store";
import { listPublicWorks } from "@/lib/works/publishing";

export const metadata = {
  description:
    "AIはエディタの中で直接動く。設定資料は貼ればAIが人物・用語・年表に分け、本文の設定矛盾をAIが拾う。キャラクター同士の会話シミュレーション、縦書き・段組のレイアウト編集と着せ替え、制作記録に基づくAI生成度の判定つき。12月12日ベータ版公開。",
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
      alternateName: "Novellm — 新時代のAI小説執筆支援&投稿サイト",
      url: "https://novellm.mct-official.com/",
      inLanguage: "ja",
    },
    {
      "@type": "WebApplication",
      "@id": "https://novellm.mct-official.com/#app",
      name: "Novellm",
      alternateName: "Novellm — 新時代のAI小説執筆支援&投稿サイト",
      url: "https://novellm.mct-official.com",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      inLanguage: "ja",
      isPartOf: { "@id": "https://novellm.mct-official.com/#website" },
      description:
        "新時代のAI小説執筆支援&投稿サイト。AIはエディタの中で本文と設定を知った状態で動き、設定資料の振り分け、設定矛盾のチェック、キャラクター同士の会話シミュレーションを行う。レイアウト編集と着せ替え、制作記録に基づくAI生成度の判定つき。",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "JPY",
        url: "https://novellm.mct-official.com/pricing",
      },
    },
  ],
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

const READ_FEATURES = [
  {
    title: "書いたら、公開",
    body: "下書きを公開に切り替えるだけ。一覧にはジャンル・タグ検索と、新着・更新・人気順で載る。新人・新作のバッジも付く。",
  },
  {
    title: "感想は話ごとに届く",
    body: "作品全体への感想と、話ごとの感想。返信も付く。更新の通知は、作者をフォローした人へ届く仕組みだ。",
  },
  {
    title: "予約投稿は分単位",
    body: "次の話を書き溜めて、公開日時を分まで指定する。",
  },
  {
    title: "数字で見る作者画面",
    body: "総PV、日別PV、話別の到達率。いいね、ブックマーク、フォロワー数も同じ画面に並ぶ。",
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

export default async function Home() {
  const works = await listPublicWorks({ sort: "new", limit: 6 });
  const stats =
    works.length > 0
      ? await getStatsForWorks(works.map((work) => work.id))
      : new Map();

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-6 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <PublicHeader />

      <section className="motion-hero py-14 text-center sm:py-20">
        <p className="text-[11px] tracking-[0.2em] text-emerald-400">
          2026年12月12日 ベータ版公開
        </p>
        <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">
          新時代のAI小説
          <br />
          執筆支援&投稿サイト
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-neutral-400">
          AIは、エディタの中で直接動く。
          本文も設定も知った状態で校正し、矛盾を拾い、キャラクター同士の会話まで試せる。
          書き場のレイアウトも見た目も、自分の好みに合わせられる。
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            href="/signin"
            className="motion-press bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500"
          >
            無料で始める
          </Link>
          <Link
            href="/pricing"
            className="motion-press border border-neutral-700 bg-neutral-900 px-5 py-2.5 text-sm text-neutral-300 transition-colors hover:bg-neutral-800"
          >
            料金を見る
          </Link>
        </div>
        <p className="mt-3 text-[10px] text-neutral-500">
          ベータ参加者募集中。無料プランはカード登録なし。ログインはパスキーか、メールアドレスとパスワードで。
        </p>
        <p className="mt-2 text-xs text-neutral-400">
          読むだけなら{" "}
          <Link href="/explore" className="motion-link text-emerald-400">
            公開作品を見る →
          </Link>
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

      {works.length > 0 ? (
        <section className="pb-16">
          <div className="flex items-end justify-between gap-3">
            <SectionHeading
              label="公開中"
              title="公開中の作品"
              body="ここで書かれて、公開された作品。AI生成度の内訳は、各作品の制作記録から出している。"
            />
            <Link
              href="/explore"
              className="motion-link shrink-0 text-xs text-emerald-400"
            >
              作品一覧へ →
            </Link>
          </div>
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {works.map((work, i) => {
              const stat = stats.get(work.id);
              return (
                <Link
                  key={work.id}
                  href={`/read/${work.slug}`}
                  data-reveal
                  style={{ "--reveal-delay": `${Math.min(i, 5) * 60}ms` } as CSSProperties}
                  className="motion-card flex min-w-0 gap-3 border border-neutral-800 bg-neutral-900/60 p-3 transition-colors hover:border-neutral-600"
                >
                  <WorkCover
                    title={work.title}
                    author={work.author}
                    coverImageId={work.coverImageId}
                    className="w-16 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{work.title}</p>
                    <p className="mt-0.5 truncate text-[11px] text-neutral-500">
                      {work.author} ・ {work.totalChars.toLocaleString()} 字
                    </p>
                    <p className="mt-1.5 line-clamp-2 break-words text-[11px] leading-relaxed text-neutral-400">
                      {work.description || "あらすじはまだありません。"}
                    </p>
                    <p className="mt-1.5 text-[11px] text-neutral-500">
                      {stat ? `${stat.views} PV ・ ♥ ${stat.likes} ・ ブクマ ${stat.bookmarks}` : ""}
                    </p>
                    {work.showProvenance && work.snapshot ? (
                      <div className="mt-2">
                        <ProvenanceBar
                          totals={work.snapshot.breakdown}
                          showLegend={false}
                        />
                      </div>
                    ) : null}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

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
          label="投稿"
          title="投稿サイトとしての基本も"
          body="公開、感想、予約投稿、作者画面。書き終えたら別サイトへ移す作業はなく、感想とPVは作者画面に戻ってくる。"
        />
        <FeatureGrid items={READ_FEATURES} />
      </section>

      <section className="pb-16">
        <SectionHeading
          label="来歴"
          title="AI生成度は、推定ではなく記録"
          body="外から文章を読んで当てる判定ではない。Novellmの中で、いつ、どの部分にAIを使ったか。その記録と本文ハッシュを公開時点で固定する。正確に判定できるのは、エディタ内だけで編集された本文で、外からコピペした文章が混ざると正確性は落ちる。後から本文を書き換えれば、証明とは一致しなくなる。"
        />
        <div className="mt-5 grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
          <figure data-reveal className="motion-card border border-neutral-800 bg-neutral-900/60 p-2">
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
              公開証明のページ。本文ハッシュとAI生成度の内訳が並び、リンクを知っていれば誰でも同じ値を確かめられる。
            </figcaption>
          </figure>
          <figure data-reveal className="motion-card border border-neutral-800 bg-neutral-900/60 p-2">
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
              作品ページの上部には内訳バー。読者は、読み始める前にAIの関わり方が分かる。
            </figcaption>
          </figure>
        </div>
      </section>

      <section data-reveal className="mb-12 border border-neutral-800 bg-neutral-900/40 p-6 text-center">
        <h2 className="text-sm font-semibold">AIの請求は、Novellmを通らない</h2>
        <p className="mx-auto mt-1 max-w-2xl text-[11px] leading-relaxed text-neutral-400">
          BYOKで使う本文と設定は、登録したプロバイダーへ直接送られる。払うのは各社の利用料だけで、Novellmが上乗せして売ることはない。
          ベータ期間中はこのBYOKのみで、APIキー不要の運営AIは提供していない。ベータ期間中の無料プランで使えるAIは、AI校正・設定チェック（矛盾チェック）・AIチャット・会話シミュレーションで、設定集・AI自動振り分け、AI本文生成、画像生成は有料プラン予定のため現在は使えない（有料プランは準備中）。詳しくは料金ページへ。
        </p>
      </section>

      <PublicFooter />
    </div>
  );
}
