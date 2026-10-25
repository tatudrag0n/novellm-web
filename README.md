# Novellm Web

Novellm を**無料で公開する Web サイト**として開発するプロジェクト。
デスクトップ版(既存の Electron アプリ)はそのまま残す。

- **収益化はしない**(プラン・課金・Stripe は対象外)
- **AI は BYOK**(ユーザー自身の API キー)。運営は AI 原価を負担しない
- 技術: Next.js 16 + Tailwind + Drizzle + PGlite/PostgreSQL + Vercel

## ドキュメント

- [Web アプリ設計](./docs/01-web-app.md) — 機能・アーキテクチャ・公開形態・ロードマップ
- [プロバイダープリセット](./config/providers.ts) — OpenCode Go / Sarashina / OpenAI 等の接続定義
- [AI 単価の参考表](./config/ai-pricing.ts) — ユーザー向けの推定利用料表示用

## 実装済み

- BYOK プロバイダー設定 UI(`/settings/ai`)
- API キーの暗号化保存(AES-256-GCM)
- 接続テスト(OpenAI Chat / Anthropic Messages / OpenAI Responses)
- OpenCode Go 対応(`x-opencode-session` ヘッダー)

## 開発

```sh
pnpm install
cp .env.example .env.local   # BYOK_MASTER_KEY を設定(32 バイトの base64)
pnpm dev                     # http://localhost:3000
```

- ローカル DB は PGlite(`.data/pglite`)。`DATABASE_URL` を設定すると Neon を使う
- 認証は暫定で固定の開発ユーザー。公開時は Auth.js に置き換える
- 作品の保存・エディタ・AI 生成は未実装(ロードマップ参照)

```sh
pnpm test        # 暗号化・バリデーションのテスト
pnpm typecheck
pnpm build
```

## 次のステップ

1. 公開形態の決定(ログインなしのローカル完結 / アカウントあり / ハイブリッド)
2. 認証またはブラウザ内キー保存
3. エディタ + IndexedDB 保存 + 保存履歴
4. ファイル保存 + Markdown エクスポート
5. AI プロキシ(校正・設定チェック・生成)
6. デプロイ
