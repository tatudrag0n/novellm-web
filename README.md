# Novellm Web

Novellm を**無料で公開する Web サイト**として開発するプロジェクト。
デスクトップ版(既存の Electron アプリ)はそのまま残す。

- **収益化はしない**(プラン・課金・Stripe は対象外)
- **AI は BYOK**(ユーザー自身の API キー)。運営は AI 原価を負担しない
- 技術: Next.js 16 + Tailwind + Drizzle + Cloudflare D1 + Auth.js + Cloudflare Workers(OpenNext)

## ドキュメント

- [Web アプリ設計](./docs/01-web-app.md) — 機能・アーキテクチャ・公開形態・ロードマップ
- [デプロイ手順](./docs/02-deploy.md) — Cloudflare Workers + D1 + Google OAuth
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
- BYOK プロバイダー設定(OpenCode Go / Sarashina / OpenAI / Anthropic / OpenRouter / LM Studio / Ollama)
- API キーの暗号化保存(AES-256-GCM)
- AI 校正・設定チェック・本文生成
- Google ログイン(開発用ログインあり)

## 開発

```sh
pnpm install
cp .env.example .env.local   # AUTH_SECRET / BYOK_MASTER_KEY を設定
pnpm dev                     # http://localhost:3000
```

- ローカル DB は SQLite(`.data/novellm.db`)。本番は Cloudflare D1
- 開発用ログイン: `dev@novellm.local` / `dev`(`.env.local` の `AUTH_DEV_PASSWORD`)
- 本番では `AUTH_DEV_LOGIN` を設定しない(開発用ログインが無効になる)

```sh
pnpm test        # 暗号化・バリデーション・エクスポート・AI正規化
pnpm typecheck
pnpm lint
pnpm build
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
- `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`(公開用)
- `BYOK_MASTER_KEY`
- 暫定運用: `AUTH_DEV_LOGIN` / `AUTH_DEV_PASSWORD`

## 次の候補

1. 表示設定(縦書き・フォント・字下げ)
2. 本文選択から表現集へ登録
3. 相関図(人物関係)
4. 設定チェックに世界観・年表も参照させる
