import Link from "next/link";
import { LEGAL_CONFIG } from "@/lib/legal/config";
import { PublicHeader } from "@/components/layout/PublicHeader";

const SECTIONS: Array<{ title: string; items: Array<{ q: string; a: string }> }> = [
  {
    title: "使い方",
    items: [
      {
        q: "何から始めればいいですか?",
        a: "ログイン後、「新規作品」で作品を作り、左の一覧から話を追加して本文を書きます。人物設定・世界観・表現集は上部のタブから開けます。",
      },
      {
        q: "自動保存はされますか?",
        a: "本文は入力が止まって約2秒後に自動保存されます。手動保存と、10分間隔の保存履歴も残ります。",
      },
      {
        q: "見た目を変えられますか?",
        a: "画面上部の「着せ替え」から、着せ替え10種（紙色・文庫・桜・森・雪・夜空・猫・海・装丁の通常9種＋ベータ期間中の登録で使える限定テーマ「ベータ」。枠の形や装飾もテーマごとに変わります）と、フォントは端末のゴシック・明朝・丸ゴシックに加え、Webフォント（Zen角ゴシック・ひな明朝・Zen丸ゴシック・キウイ丸）も選べます。Webフォントは選んだ分だけ読み込みます。選択はこの端末に保存されます。",
      },
      {
        q: "ベータテスター限定の着せ替えとは何ですか?",
        a: "ベータ期間中に登録した方だけが選べる限定テーマ「ベータ」（深い藍＋金）です。ベータ期間中に登録したアカウントは自動で対象になり、正式版になった後もそのまま使い続けられます。対象でないアカウントでは、着せ替えの一覧に鍵付きで表示されます。",
      },
      {
        q: "エクスポートできますか?",
        a: "本文画面の「Markdown」「平文」「なろう記法」「カクヨム記法」から出力できます。",
      },
    ],
  },
  {
    title: "AI と BYOK",
    items: [
      {
        q: "AI の料金はかかりますか?",
        a: "ベータ期間中、AI は BYOK(ご自身の API キー)のみで使えます。利用料は各プロバイダーに直接支払い、Novellm への AI 利用料はかかりません。API キー不要の運営 AI はベータでは提供していません。",
      },
      {
        q: "どのプロバイダーに対応していますか?",
        a: "OpenAI / Anthropic (Claude) / Google Gemini / Mistral / xAI (Grok) / DeepSeek / OpenRouter / OpenCode Go / LM Studio / Ollama に対応しています。AI設定から登録してください。",
      },
      {
        q: "AI がタイムアウトします。",
        a: "推論の多いモデルは時間がかかります。AI設定で flash 系のモデルに変えるか、少し待ってから再実行してください。",
      },
    ],
  },
  {
    title: "料金と契約",
    items: [
      {
        q: "無料プランでできることは?",
        a: "ベータ期間中は無料プランのみ提供していますが、BYOK（ご自身のAPIキー）でほぼ全機能が使えます。作品は20件まで、保存履歴は100件まで表示します。AI校正・設定チェック（矛盾チェック）、設定集・AI自動振り分け、AI本文生成、AIチャット・会話シミュレーション、表紙・キャラクター画像の生成（月20枚まで）、音声入力、着せ替え10種（ベータ期間中の登録で限定テーマ付き）、レイアウト編集が使えます。有料プランは準備中で購入もまだできません。",
      },
      {
        q: "有料プランはありますか?",
        a: "ベータ期間中は無料プランのみ提供しています。有料プランは準備中で購入できず、料金ページに正式版の予定を載せています。ベータ期間中は、有料プラン予定の機能もBYOKでほぼ全て使えます。正式版ではプランごとの制限に戻る予定です。",
      },
      {
        q: "解約はできますか?",
        a: "有料プランの販売開始後は、「プラン」画面の「契約を管理」からいつでも解約できます。契約期間の終了までは有料機能を利用できます。",
      },
      {
        q: "返金はできますか?",
        a: "デジタルサービスの性質上、決済後の返金は原則として行いません。二重決済や重大な障害があった場合は個別に対応します。",
      },
    ],
  },
  {
    title: "アカウントとセキュリティ",
    items: [
      {
        q: "パスワードは必要ですか?",
        a: "基本は不要です。パスキー(生体認証・PIN)でログインします。パスキーが使えない環境では、メールアドレスとパスワードでも登録・ログインできます。",
      },
      {
        q: "端末をなくしました。",
        a: "「セキュリティ」で発行した復旧コードがあれば、ログイン画面の「復旧」タブから新しいパスキーを登録できます。",
      },
      {
        q: "アカウントを削除したい。",
        a: "「アカウント」画面から削除できます。作品・設定・API キー・パスキーがすべて削除され、有効な契約は解約されます。",
      },
    ],
  },
];

export const metadata = {
  title: "ヘルプ",
  description: "Novellmの操作、AIの料金、解約と返金、端末をなくしたときの復旧。実際に迷いやすいところへの回答。",
  alternates: { canonical: "/help" },
};

export default function HelpPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-10">
      <PublicHeader />

      <h1 className="mt-10 text-2xl font-bold">ヘルプ</h1>
      <p className="mt-2 text-xs text-neutral-400">
        操作、AIの料金、解約と返金、アカウントの復旧。迷いやすいところだけを集めた。ここにない話は、下の連絡先へ。
      </p>

      <div className="mt-8 space-y-8">
        {SECTIONS.map((section) => (
          <section key={section.title}>
            <h2 className="text-sm font-semibold text-emerald-300">{section.title}</h2>
            <dl className="mt-3 space-y-3">
              {section.items.map((item) => (
                <div
                  key={item.q}
                  className="border border-neutral-800 bg-neutral-900/60 p-3"
                >
                  <dt className="text-xs font-medium text-neutral-200">{item.q}</dt>
                  <dd className="mt-1 text-[11px] leading-relaxed text-neutral-400">
                    {item.a}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>

      <section className="mt-10 border border-neutral-800 bg-neutral-900/40 p-4">
        <h2 className="text-sm font-semibold">お問い合わせ</h2>
        <p className="mt-1 text-[11px] text-neutral-400">
          メール:{" "}
          {LEGAL_CONFIG.email.trim() !== "" ? (
            <a href={`mailto:${LEGAL_CONFIG.email}`} className="text-emerald-400 hover:underline">
              {LEGAL_CONFIG.email}
            </a>
          ) : (
            <span>準備中です</span>
          )}
        </p>
      </section>

      <div className="mt-8 flex flex-wrap gap-4 border-t border-neutral-800 pt-4 text-[10px] text-neutral-500">
        <Link href="/terms" className="hover:text-neutral-300">
          利用規約
        </Link>
        <Link href="/privacy" className="hover:text-neutral-300">
          プライバシーポリシー
        </Link>
        <Link href="/legal" className="hover:text-neutral-300">
          特定商取引法に基づく表記
        </Link>
        <Link href="/pricing" className="hover:text-neutral-300">
          料金
        </Link>
        <Link href="/contact" className="hover:text-neutral-300">
          お問い合わせ
        </Link>
      </div>
    </div>
  );
}
