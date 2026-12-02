import Link from "next/link";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { ProvenanceBar } from "@/components/works/ProvenanceBar";
import { WorkCover } from "@/components/read/WorkCover";
import { getStatsForWorks } from "@/lib/social/store";
import { listPublicWorks } from "@/lib/works/publishing";

export const metadata = {
  description:
    "ルビ・圏点の本文エディタ、人物設定、世界観、表現集、設定資料の AI 自動振り分けをひとつに。AI は BYOK で、使うモデルと費用を選べます。作品の公開、感想・フォロー・予約投稿・作者解析と、AI生成度の証明にも対応。",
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

const WRITE_FEATURES = [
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
    body: "Markdown・平文・カクヨム記法・なろう記法で出力。書いたものを閉じ込めません。",
  },
];

const READ_FEATURES = [
  {
    title: "公開と発見",
    body: "書いた作品はそのまま公開。ジャンル・タグ・キーワード検索と、新着・更新・人気の並び替えで読者に届きます。新人・新作バッジつき。",
  },
  {
    title: "感想・いいね・フォロー",
    body: "話ごと・作品ごとの感想（返信つき）、いいね、ブックマーク、作者フォロー。更新はフォロワーへ通知されます。",
  },
  {
    title: "予約投稿",
    body: "話ごとに公開日時を分単位で予約できます。連載の更新ペースを崩さずに書き溜められます。",
  },
  {
    title: "作者ダッシュボード",
    body: "総PV・日別PV・話別PVと到達率、いいね・ブックマーク・フォロワー数をいつでも確認できます。",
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
      <p className="text-[11px] tracking-[0.2em] text-emerald-500">{label}</p>
      <h2 className="mt-1 text-xl font-bold">{title}</h2>
      <p className="mt-1 text-xs leading-relaxed text-neutral-400">{body}</p>
    </div>
  );
}

function FeatureGrid({ items }: { items: { title: string; body: string }[] }) {
  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((f) => (
        <div key={f.title} className="border border-neutral-800 bg-neutral-900/60 p-4">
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

      <section className="py-14 text-center sm:py-20">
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
          書いた作品はそのまま公開でき、感想とフォローで読者とつながり、
          AI生成度の内訳も証明つきで示せます。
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

      <section className="pb-16">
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

      {works.length > 0 ? (
        <section className="pb-16">
          <div className="flex items-end justify-between gap-3">
            <SectionHeading
              label="NOW PUBLISHING"
              title="公開中の作品"
              body="Novellm で書かれ、公開されている作品です。AI生成度は制作記録に基づく来歴表示です。"
            />
            <Link
              href="/explore"
              className="shrink-0 text-xs text-emerald-400 hover:underline"
            >
              作品一覧へ →
            </Link>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {works.map((work) => {
              const stat = stats.get(work.id);
              return (
                <Link
                  key={work.id}
                  href={`/read/${work.slug}`}
                  className="flex gap-3 border border-neutral-800 bg-neutral-900/60 p-3 transition-colors hover:border-neutral-600"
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
                    <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-neutral-400">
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
          label="WRITE"
          title="書くための道具が、全部入り"
          body="エディタと設定管理と AI をひとつの作品スペースに。書くものと設定を往復しながら進められます。"
        />
        <FeatureGrid items={WRITE_FEATURES} />
      </section>

      <section className="pb-16">
        <SectionHeading
          label="PUBLISH & CONNECT"
          title="公開すれば、読者とつながる"
          body="公開した作品は検索と並び替えで見つけてもらえ、反応は通知とダッシュボードに届きます。"
        />
        <FeatureGrid items={READ_FEATURES} />
      </section>

      <section className="pb-16">
        <SectionHeading
          label="PROVENANCE"
          title="AI とどう書いたか、証明できる"
          body="AI生成度は外部テキストへの推定判定ではなく、Novellm 内の制作記録に基づく来歴です。公開時点の内訳と本文ハッシュを固定し、誰でも検証できます。"
        />
        <div className="mt-5 grid items-start gap-3 sm:grid-cols-2">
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
        </div>
      </section>

      <section className="mb-12 border border-neutral-800 bg-neutral-900/40 p-6 text-center">
        <h2 className="text-sm font-semibold">AI の費用は、あなたのキーで。</h2>
        <p className="mx-auto mt-1 max-w-2xl text-[11px] leading-relaxed text-neutral-400">
          本文や設定は、あなたが登録した AI プロバイダーへ送信されます。
          運営が AI を再販することはありません。使った分だけ、プロバイダーとの契約に従って支払います。
        </p>
      </section>

      <PublicFooter />
    </div>
  );
}
