# Novellm Web

Novellm を Web サービスとして公開するためのプロジェクト。
デスクトップ版(既存の Electron アプリ)はそのまま残し、Web 版は無料 + 4 段階の有料プランで運用する。

## ドキュメント

- [収益化設計(BYOK 版)](./docs/01-monetization.md) — プラン・キー管理・データモデル・法務・ロードマップ
- [プラン設定](./config/plans.ts) — 実装用のプラン定義(単一の真実の源)
- [プロバイダープリセット](./config/providers.ts) — OpenCode Go / Sarashina / OpenAI 等の接続定義
- [AI 単価の参考表](./config/ai-pricing.ts) — ユーザー向けの推定利用料表示用

## 方針

- **AI は全プラン BYOK**(ユーザー自身の API キー)。運営は AI 原価を負担しない
- **無料版**: 2 作品・ブラウザ内保存 + ファイル保存・Markdown 出力・保存履歴 10 回・BYOK AI
- **有料版**: Light ¥500 / Medium ¥1,980 / Heavy ¥5,000 / Nova ¥10,000(月額)。
  年払いは 2 か月分無料。プランは保存容量・同期・アプリ機能で差別化
- **技術**: Next.js + Tailwind + Drizzle + PostgreSQL + Stripe + Vercel
- **キー管理**: 常に暗号化保存(KMS/エンベロープ暗号化)。ログ・分析にキーを出さない

## ステータス

- [x] 収益化設計(プラン・BYOK・キー管理・データモデル)
- [ ] モノレポ化・共通コア抽出
- [ ] Web 無料版 MVP(BYOK 設定含む)
- [ ] Stripe 連携(Light)
- [ ] クラウド保存・同期(Medium)
- [ ] 画像・音楽・投稿連携(Heavy)
- [ ] Nova

## 開発

```sh
pnpm install
cp .env.example .env.local   # BYOK_MASTER_KEY を設定(32 バイトの base64)
pnpm dev                     # http://localhost:3000
```

- ローカル DB は PGlite(`.data/pglite`)。`DATABASE_URL` を設定すると Neon を使う
- `/settings/ai` でプロバイダーを登録(プリセット: OpenCode Go / Sarashina / OpenAI / Anthropic / OpenRouter / LM Studio / Ollama)
- API キーは AES-256-GCM で暗号化して保存し、画面にはマスク表示のみ出す
- 認証は暫定で固定の開発ユーザー。Auth.js への置き換えは次のステップ

```sh
pnpm test        # 暗号化・バリデーションのテスト
pnpm typecheck
pnpm build
```
