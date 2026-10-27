# 収益化までのプロセス

Novellm を有料サービスとして公開するまでの手順。実装済みのものと、これから必要なものを
フェーズ順にまとめる。「私」は実装担当、「あなた」は事業・外部サービス側の作業。

---

## 0. 現状(実装済み)

| 領域 | 状態 |
|---|---|
| アプリ本体 | 本文エディタ(ルビ・圏点)・人物設定・世界観・年表・表現集・設定集 |
| AI | 校正・設定チェック・本文生成・設定資料の自動振り分け |
| 音声入力 | Light 以上(Web Speech API) |
| 画像生成 | Heavy 以上(表紙・キャラクター、OpenAI / OpenRouter 対応) |
| 認証 | パスキー + 復旧コード(10 個・1 回限り) |
| 保存 | Cloudflare D1、画像は KV |
| 課金の土台 | 5 プラン、Stripe Checkout / Portal / Webhook、プラン制限 |
| アカウント | 退会・削除、規約同意の記録 |
| 法務ページ | 利用規約・プライバシー・特商法の雛形 |
| 運用 | CI、D1 バックアップ workflow、レート制限、SEO |
| 公開 | `https://novellm.mct-official.com` |

**未完了(収益化のブロッカー)**

1. Stripe 本番の商品・Price・シークレット・Webhook が未設定
2. 法務ページの事業者情報がプレースホルダー
3. GitHub Actions のバックアップ用シークレットが未設定
4. 画像生成を実キーで最後まで通していない
5. βユーザーによる価格・UX の検証が未実施

---

## 1. 事業・法務の決定(あなた)

### 決めること

- 事業形態(個人事業主 / 法人)
- プラン構成(Free / Light / Medium / Heavy / Nova の 5 段階で出すか、まず 3 段階か)
- 価格(現案:Light ¥500、Medium ¥1,980、Heavy ¥5,000、Nova ¥10,000)
- 返金・解約ポリシー
- 18 歳未満の扱い
- 消費税の扱い(免税事業者か、課税事業者か)
- インボイス登録の要否(B2B 請求書が必要か)

### 事務

- 開業届(個人事業主の場合)
- 青色申告の申請(該当する場合)
- 事業用の銀行口座・クレジットカード(Stripe の入金先)
- 必要ならバーチャルオフィス(特商法の住所表示対策)

### 法務レビュー

- 利用規約(特に BYOK・外部 AI・免責・生成物の権利)
- プライバシーポリシー(Cloudflare / Stripe / AI プロバイダーへの委託)
- 特定商取引法に基づく表記(最終確認画面・返品条件)
- 特商法の住所・電話は「請求があった場合に開示」で省略できる特例があるが、条件の確認が必要

**完了条件**: `LEGAL_*` に実際の事業者情報を入れられる状態になり、規約・ポリシーのレビューが終わっている。

---

## 2. Stripe の本番設定(あなた + 私)

### 2.1 アカウント

- Stripe アカウントを有効化(事業情報・入金口座)
- 本番モードに切り替えられる状態にする

### 2.2 商品と Price

商品を 4 つ作り、月額・年額の Price を登録する(税込)。

| プラン | 月額 | 年額 |
|---|---|---|
| Light | ¥500 | ¥5,000 |
| Medium | ¥1,980 | ¥19,800 |
| Heavy | ¥5,000 | ¥50,000 |
| Nova | ¥10,000 | ¥100,000 |

### 2.3 Worker シークレット

```sh
"sk_live_..." | wrangler secret put STRIPE_SECRET_KEY
"whsec_..."   | wrangler secret put STRIPE_WEBHOOK_SECRET
"price_..."   | wrangler secret put STRIPE_PRICE_LIGHT_MONTH
"price_..."   | wrangler secret put STRIPE_PRICE_LIGHT_YEAR
# Medium / Heavy / Nova も _MONTH / _YEAR を設定
```

### 2.4 運営 AI

既定の AI は運営側のキーで動く。Free 用・有料用・画像用を分けて設定する。

```sh
# Free プラン用(別プロバイダ / 無料モデル)
"https://..." | wrangler secret put AI_FREE_BASE_URL
"..."         | wrangler secret put AI_FREE_API_KEY
"..."         | wrangler secret put AI_FREE_MODEL
"openai_chat" | wrangler secret put AI_FREE_PROTOCOL

# Light 以上のテキスト用
"https://openrouter.ai/api/v1" | wrangler secret put AI_TEXT_BASE_URL
"sk-or-..."                    | wrangler secret put AI_TEXT_API_KEY
"deepseek/deepseek-v4.1-flash" | wrangler secret put AI_TEXT_MODEL
"openai_chat"                  | wrangler secret put AI_TEXT_PROTOCOL

# Heavy 以上の画像用
"https://openrouter.ai/api/v1" | wrangler secret put AI_IMAGE_BASE_URL
"sk-or-..."                    | wrangler secret put AI_IMAGE_API_KEY
"google/gemini-3.1-flash-image-preview" | wrangler secret put AI_IMAGE_MODEL
"openrouter_images"            | wrangler secret put AI_IMAGE_PROTOCOL
```

未設定の場合は既存の BYOK にフォールバックする。月次上限は `ai_usage` で管理する。

### 2.4 Webhook

- URL: `https://novellm.mct-official.com/api/billing/webhook`
- イベント:
  - `checkout.session.completed`
  - `customer.subscription.created`
  - `customer.subscription.updated`
  - `customer.subscription.deleted`
  - `invoice.payment_failed`
- 署名シークレットを `STRIPE_WEBHOOK_SECRET` に設定

### 2.5 Customer Portal

- 解約を許可
- プラン変更を許可(必要なら)
- 請求履歴を表示
- 返金は手動対応

### 2.6 テスト購入(必須)

テストモードで次を一通り確認する。

1. Free ユーザーで Light を購入 → `subscriptions` が `active` / `light` になる
2. 設定集・音声入力が使えるようになる
3. Portal で解約 → 期間終了で Free に戻る
4. Medium に変更 → 本文生成が使える
5. Heavy に変更 → 表紙・キャラクター画像が使える
6. カード失敗 → `past_due` になる
7. Webhook が二重に来ても壊れない(`stripe_events`)

**完了条件**: テストカードで購入 → プラン反映 → 解約 → Free 戻りまで通る。

---

## 3. 法務ページの公開(あなた)

1. Worker シークレットに事業者情報を設定

```sh
"事業者名"       | wrangler secret put LEGAL_OPERATOR_NAME
"所在地"         | wrangler secret put LEGAL_ADDRESS
"電話番号"       | wrangler secret put LEGAL_PHONE
"メールアドレス" | wrangler secret put LEGAL_EMAIL
```

2. `/terms` `/privacy` `/legal` の内容を最終確認
3. 新規登録時の同意チェックと `terms_accepted_at` の記録を確認(実装済み)
4. 返金・解約・18 歳未満の扱いを規約に反映

**完了条件**: 3 ページにプレースホルダーが残っておらず、購入前後にリンクが見える。

---

## 4. 商品の最終確認(私 + あなた)

- [ ] Free の制限(作品 2 件・履歴 10 件)の UX を確認
- [ ] Light:設定集・AI 振り分け・音声入力
- [ ] Medium:本文生成
- [ ] Heavy:表紙生成・キャラクター画像生成を**実キー**で最後まで通す
- [ ] OpenRouter 経由のテキスト・画像を実キーで確認
- [ ] iPhone / Safari でパスキー登録・ログイン
- [ ] 復旧コードでパスキー再登録
- [ ] 退会 → 契約解約 → データ削除
- [ ] 画像の表示・削除・置き換え
- [ ] 長文(30,000 字以上)の校正・振り分け

**完了条件**: 上記がすべて通り、P0(課金・ログイン・データ消失)の不具合が 0。

---

## 5. 運用準備(あなた + 私)

### バックアップ

- GitHub リポジトリの Secrets に設定
  - `CLOUDFLARE_API_TOKEN`(D1 読み取り)
  - `CLOUDFLARE_ACCOUNT_ID`
- `backup.yml` を手動実行し、Artifact に `backup.sql` が残ることを確認
- 一度リストア手順を試す(`wrangler d1 execute --file=backup.sql`)

### 監視・アラート

- Cloudflare Notifications で Worker エラー率のメール通知
- Stripe の Webhook 失敗通知
- KV / D1 の利用量アラート
- 問い合わせメールの受信確認

### サポート

- 問い合わせ先(LEGAL_EMAIL)の受信・返信体制
- 障害時の告知手段(X / ステータスページなど)
- 返金・二重課金の対応フロー

**完了条件**: バックアップが自動で取れ、アラートが届き、問い合わせに返信できる。

---

## 6. β検証(あなた)

1. 5〜10 人に無料で使ってもらう
2. 次の点を聞く
   - どの機能に価値を感じるか
   - 月額/買い切りでいくらなら払うか
   - 離脱した箇所
3. P0/P1 の不具合を修正
4. 価格・プラン構成を必要なら調整

**完了条件**: 3 人以上が「有料でも使う」と回答し、P0 が 0。

---

## 7. ローンチ(あなた + 私)

1. Stripe を本番モードに切り替え、本番のシークレットを設定
2. 自分のカードで 1 回実際に購入 → プラン反映 → 返金
3. Webhook が本番で動くことを確認
4. 既存ユーザーへ案内(必要ならアーリーアダプター無料)
5. 告知(X / note / なろう・カクヨム界隈)
6. 最初の 1 週間は毎日ログ・決済・問い合わせを確認

**完了条件**: 実購入が通り、返金もでき、Webhook が本番で動いている。

---

## 8. ローンチ後の運用

- 指標:登録数、有料転換率、解約率、AI 利用回数、画像生成数、原価
- 月次でプラン・価格・制限を見直す
- 要望の多い機能から追加(相関図、バージョン履歴、投稿連携など)

---

## ローンチ判定チェックリスト

- [ ] Stripe 本番の商品・Price・シークレット・Webhook が設定済み
- [ ] テスト購入 → プラン反映 → 解約 → Free 戻りが通る
- [ ] 実購入 → 返金が通る
- [ ] 法務 3 ページに実情報が入っている
- [ ] 規約・プライバシーのレビュー済み
- [ ] バックアップが自動実行され、復元手順を確認済み
- [ ] Worker / Stripe のアラートが届く
- [ ] 問い合わせ窓口が受信できる
- [ ] βユーザー 5 人以上、P0 が 0
- [ ] iPhone / Safari でパスキーが動く
- [ ] 画像生成を実キーで確認済み

---

## 私が実装できる残タスク

- 初回ガイド(オンボーディング)
- ステータスページ
- 利用量ダッシュボード(AI 回数・画像数)
- メール通知(Stripe 以外の独自通知)
- 相関図・バージョン履歴・投稿連携
- 追加のテスト・監視

外部アカウントが必要なもの(Stripe の商品作成、法務情報、GitHub Secrets、
Cloudflare の通知設定)は、あなたの操作が必要。
