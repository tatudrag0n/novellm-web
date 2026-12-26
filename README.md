# Novellm Web

AIがエディタの中で動く小説執筆エディタ、Novellm の Web 版。
本文エディタ（ルビ・圏点・自動保存）に、校正・設定照合・本文生成を行う AI チャットと、
人物・世界観・年表などの設定管理を組み合わせたセルフホスト可能な Web アプリ。

- 技術: Next.js 16 + Tailwind CSS + Drizzle + Cloudflare D1 + Auth.js + Cloudflare Workers（OpenNext）
- AI は BYOK（自分の API キー）対応。OpenAI / Anthropic / OpenRouter / Ollama など
- ログインはパスキー（WebAuthn）＋メールアドレス・パスワード
- アプリ版: https://github.com/tatudrag0n/novellm-app

## 開発

```sh
pnpm install
cp .env.example .env.local   # AUTH_SECRET / BYOK_MASTER_KEY を設定
pnpm dev                     # http://localhost:3000
```

ローカル DB は SQLite（`.data/novellm.db`）。本番は Cloudflare D1。

```sh
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

## デプロイ

Cloudflare Workers + D1。`wrangler.jsonc` の D1 / KV の ID とルートは
自分の環境のものに置き換えること。必要なシークレットは `.env.example` を参照
（`AUTH_SECRET` / `BYOK_MASTER_KEY` ほか。Stripe と運営 AI は未設定でも起動する）。

## ライセンス

MIT License。詳細は [LICENSE](./LICENSE) を参照。
Novellm の名称・ロゴはライセンスの対象外。
