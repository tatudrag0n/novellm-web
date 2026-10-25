# Novellm Web

Novellm を Web サービスとして公開するためのプロジェクト。
デスクトップ版(既存の Electron アプリ)はそのまま残し、Web 版は無料 + 4 段階の有料プランで運用する。

## ドキュメント

- [収益化設計](./docs/01-monetization.md) — プラン・課金・利用量計測・法務・ロードマップ
- [プラン設定](./config/plans.ts) — 実装用のプラン定義(単一の真実の源にする予定)

## 方針

- **無料版**: AI なし・2 作品・ブラウザ内保存 + ファイル保存・Markdown 出力・保存履歴 10 回
- **有料版**: Light ¥500 / Medium ¥3,000 / Heavy ¥10,000 / Nova ¥30,000(AI クレジットと容量を段階拡大)
- **技術**: Next.js + Tailwind + Drizzle + PostgreSQL + Stripe + Vercel
- **AI**: 有料版は商用利用可能な AI プロバイダーをサーバー経由で呼び、クレジットで利用量を管理
  (デスクトップ版は従来どおり持ち込みキー)

## ステータス

- [x] 収益化設計(プラン・課金フロー・データモデル)
- [ ] モノレポ化・共通コア抽出
- [ ] Web 無料版 MVP
- [ ] Stripe 連携(Light)
- [ ] AI 機能 + 利用量計測(Medium)
- [ ] 画像・音楽・投稿連携(Heavy)
- [ ] Nova

## 開発

(Web アプリの雛形は未作成。設計確定後に `pnpm create next-app` で開始する)
