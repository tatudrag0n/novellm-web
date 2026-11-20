# Novellm Web

Novellm を Web サービスとして公開するプロジェクト。
デスクトップ版(既存の Electron アプリ)はそのまま残す。

- **収益化する**(Free + 4 段階の有料プラン、Stripe)
- **AI は運営 AI が既定**(月次上限つき)。上級者は BYOK(自分の API キー)に切り替え可能
- 技術: Next.js 16 + Tailwind + Drizzle + Cloudflare D1 + Auth.js + Cloudflare Workers(OpenNext)

## ドキュメント

- [Web アプリ設計](./docs/01-web-app.md) — 機能・アーキテクチャ・公開形態・ロードマップ
- [デプロイ手順](./docs/02-deploy.md) — Cloudflare Workers + D1 + パスキー
- [収益化までのプロセス](./docs/03-launch.md) — Stripe・法務・運用・β検証・ローンチ判定
- [プロバイダープリセット](./config/providers.ts) — OpenCode Go / Sarashina / OpenAI 等の接続定義
- [AI 単価の参考表](./config/ai-pricing.ts) — ユーザー向けの推定利用料表示用

## 実装済み

- 作品・話(章)の管理
- 本文エディタ(ルビ・圏点・2秒自動保存・文字数)
- 保存履歴(手動 + 10分間隔、復元)
- エクスポート(Markdown / 平文 / なろう記法)
- 人物設定(プロフィール・別名・色)
- 世界観・時系列(用語集・年表)
- 表現集(種類・強度・タグ・使用履歴)
- 設定集(設定資料の取り込み・AI 自動振り分け)
- 音声入力(Light プラン以上)
- 表紙・キャラクター画像の AI 生成(Heavy プラン以上)
- AIチャット(「第六話を校正して」などの自然な指示で校正・設定照合・本文生成・設定メモ整理)
- AIチャットからの設定保存・書き換え(人物・世界観・年表・設定資料を会話で更新)
- 作品内タブ(本文 / AIチャット / 設定・素材メニュー)とスケルトン表示
- BYOK プロバイダー設定(OpenCode Go / Sarashina / OpenAI / Anthropic / OpenRouter / LM Studio / Ollama)
- API キーの暗号化保存(AES-256-GCM)
- AI 校正・設定チェック・本文生成
- パスキー(WebAuthn)でログイン
- メールアドレス + パスワードでも登録・ログイン(パスキーが使えない環境向け・併用可)
- 復旧コードによるパスキーの再登録
- 公開料金ページ・ヘルプ・アカウント削除
- 5 プランと Stripe サブスクリプション

## 開発

```sh
pnpm install
cp .env.example .env.local   # AUTH_SECRET / BYOK_MASTER_KEY を設定
pnpm dev                     # http://localhost:3000
```

- ローカル DB は SQLite(`.data/novellm.db`)。本番は Cloudflare D1
- ログインはパスキー(WebAuthn)が基本。初回は `/signin` の「新規登録」でメールアドレスとパスキーを登録する。パスキーが使えない環境では同じ `/signin` の「メールアドレスとパスワード」からも登録・ログインできる
- 別端末でパスキーログインしている場合は、その端末でログインしたあと「設定 › セキュリティ」からパスワードを設定できる。以後はメールアドレスとパスワードでもログインできる(`/api/password/register` はログイン済み本人のメールアドレスなら パスワード設定として通り、他人のメールアドレスは 409 `EMAIL_TAKEN` で拒否する)
- ローカルでは `localhost` がパスキーの RP ID になる(`PASSKEY_RP_ID` / `PASSKEY_ORIGIN` で上書き可)

```sh
pnpm test        # 暗号化・バリデーション・エクスポート・AI正規化
pnpm typecheck
pnpm lint
pnpm build
```

## 課金 (Stripe)

サブスクリプションは Stripe Checkout で受ける。設定済みの値は次のとおり(2026-11-09 作成・live モード)。

- Product は4つ(`Novellm Light` / `Medium` / `Heavy` / `Nova`)、それぞれに月額・年額の Price を1つずつ。
- 環境変数は `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` / `STRIPE_PRICE_<PLAN>_<MONTH|YEAR>` の12個。
  ローカルは `.env.local`、本番は `wrangler secret put` で Worker に登録する。
- webhook endpoint は `https://novellm.mct-official.com/api/billing/webhook`。
  `checkout.session.completed` / `customer.subscription.created|updated|deleted` / `invoice.payment_failed` を購読する。
- 未設定でもアプリは起動し、課金画面が「準備中」になる(`isStripeConfigured()` が false)。

```sh
# 本番の secret を入れ直すとき(値は表示させない)
npx wrangler secret put STRIPE_SECRET_KEY
npx wrangler secret put STRIPE_WEBHOOK_SECRET
```

## デプロイ

[デプロイ手順](./docs/02-deploy.md) を参照。
Cloudflare Workers + D1 で公開できる(無料の `*.workers.dev` サブドメイン)。

```sh
pnpm build:worker
wrangler deploy
```

必要なシークレット:

- `AUTH_SECRET`
- `BYOK_MASTER_KEY`

## 次の候補

1. 表示設定(縦書き・フォント・字下げ)
2. 本文選択から表現集へ登録
3. 相関図(人物関係)
4. 設定チェックに世界観・年表も参照させる
