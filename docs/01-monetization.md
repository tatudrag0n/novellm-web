# Novellm Web 収益化設計

Novellm を Web サービスとして公開し、無料版 + 4 段階の有料プランで収益化するための設計。
デスクトップ版は従来どおり残す(持ち込み API キー方式のため、運営コストは発生しない)。

- 対象: Web 版(新規) / デスクトップ版(既存)
- 技術スタック: Next.js (App Router) + Tailwind + Drizzle + PostgreSQL + Stripe + Vercel
- 決済: Stripe サブスクリプション(JPY・月額)

---

## 1. プラン定義

| プラン | 月額(税込) | 作品数 | AI クレジット/月 | クラウド容量 | 主な機能 |
|---|---|---|---|---|---|
| Free | ¥0 | 2 | 0 | 0(ローカルのみ) | ブラウザ内保存・ファイル保存・Markdown 出力・保存履歴 10 回 |
| Light | ¥500 | 無制限 | 500,000 | 100 MB | 設定チェック・校正・自動データインポート・オンライン保存 |
| Medium | ¥3,000 | 無制限 | 3,500,000 | 500 MB | Light + 本文生成・キャラクターシミュレーション・自動相関整理 |
| Heavy | ¥10,000 | 無制限 | 12,500,000 | 2 GB | Medium + 人物画像・表紙絵・漫画風出力・イメージソング・投稿サイト自動投稿 |
| Nova | ¥30,000 | 無制限 | 50,000,000 | 10 GB | Heavy + 大容量・大量利用枠 |

- クレジット比は Light を 1 としたとき Medium 7 倍 / Heavy 25 倍 / Nova 100 倍(要件どおり)
- 金額・容量・クレジットは `plans` 設定で一元管理し、コード変更なしで調整可能にする
- 表示価格は税込。インボイス制度対応のため Stripe Tax / Stripe Invoicing を利用する
- **動画生成は非対応**とする。理由は (1) 原価が高い(HD で 1 秒 ≈ ¥23)、(2) 生成待ち時間が長い、
  (3) 品質のばらつきが大きくサポート負担が増える、(4) 権利・モデレーションのリスクが高い。
  Heavy の「イメージアニメ」は、静止画をパン/ズーム/テキストで動かす**簡易アニメをクライアント側で
  生成**する形に置き換える場合のみ対応する(AI 原価ゼロ)

---

## 2. 課金単位(クレジット)の設計

AI 機能ごとに原価が大きく異なるため、**単一のクレジット**に換算して残量を管理する。

| 操作 | 消費クレジット | 備考 |
|---|---|---|
| テキスト生成(入力+出力 1 トークン) | 1 | 校正・設定チェック・本文生成・シミュレーション・相関整理 |
| 画像生成 1 枚 | 20,000 | 人物画像・表紙絵 |
| 漫画風 1 ページ | 80,000 | 画像 4 枚相当 + レイアウト処理 |
| イメージソング 1 曲 | 50,000 | |
| 投稿サイト自動投稿 1 回 | 500 | API 呼び出し・変換コスト |

- クレジットは**月次リセット**(暦月)。繰り越しなし
- 残量不足時は事前に 402/403 を返し、UI に「残りクレジット」とアップグレード導線を表示
- 実装初期はテキストのみ(Free は 0)。画像・音楽系は Heavy 実装時に有効化する

### 2.1 原価の考え方

```
月間粗利 = 月額 - (AI 原価 + ストレージ原価 + 決済手数料 3.6% + インフラ按分)
AI 原価 = テキスト: クレジット数 × 1token 単価
          画像: 枚数 × 1 枚単価 ...
```

- 有料版で使う AI プロバイダーの従量単価で `unitCost` を設定する。単価は
  `config/ai-pricing.ts` に集約し、ベンダー変更・値下げ時に即座に反映できるようにする
- 目安: Light ¥500 の AI 原価を ¥100 以下(粗利率 80% 以上)に収める。
  仮にテキスト 1M トークン = ¥100 とすると 500,000 クレジット ≈ ¥50 で余裕がある
- Heavy は画像系の原価が支配的なため、**機能別の上限**(例: 画像 100 枚/月)を
  クレジットとは別に設け、1 機能への集中利用を防ぐ

---

## 3. 機能マトリクス

| 機能 | Free | Light | Medium | Heavy | Nova |
|---|---|---|---|---|---|
| 本文エディタ(ルビ・圏点) | ○ | ○ | ○ | ○ | ○ |
| ブラウザ内保存(IndexedDB) | ○ | ○ | ○ | ○ | ○ |
| ファイル保存(.nvl / Markdown) | ○ | ○ | ○ | ○ | ○ |
| Markdown エクスポート | ○ | ○ | ○ | ○ | ○ |
| 保存履歴 | 10 回 | 無制限 | 無制限 | 無制限 | 無制限 |
| 作品数 | 2 | 無制限 | 無制限 | 無制限 | 無制限 |
| クラウド保存・同期 | - | ○ | ○ | ○ | ○ |
| 設定チェック(整合性) | - | ○ | ○ | ○ | ○ |
| 校正 | - | ○ | ○ | ○ | ○ |
| 自動データインポート | - | ○ | ○ | ○ | ○ |
| 本文生成 | - | - | ○ | ○ | ○ |
| キャラクターシミュレーション | - | - | ○ | ○ | ○ |
| 自動相関整理 | - | - | ○ | ○ | ○ |
| 人物画像・表紙絵 | - | - | - | ○ | ○ |
| 漫画風出力 | - | - | - | ○ | ○ |
| イメージソング | - | - | - | ○ | ○ |
| 投稿サイト自動投稿 | - | - | - | ○ | ○ |

- 無料版は **AI ルート自体を 403** で塞ぐ(クレジット 0 のため実質不可)
- デスクトップ版は全機能を持ち込みキーで利用可能(運営コストゼロ)。Web 有料版の差別化は
  「クラウド保存・同期」「AI を自前で契約不要で使える」「画像・音楽・投稿連携」
- 動画生成は全プラン非対応(§1 の理由)。静止画ベースの簡易アニメのみ、クライアント側で提供可

---

## 4. アーキテクチャ

```
[Browser]
  ├─ エディタ (React + Tiptap)
  ├─ IndexedDB (無料版の作品・履歴)
  └─ File System Access API (ファイル保存)
        │
        ▼
[Next.js on Vercel]
  ├─ Auth.js (Google / メールリンク)
  ├─ API Route / Server Action
  │    ├─ entitlement チェック (プラン・残クレジット)
  │    ├─ AI プロキシ → 選択した AI プロバイダー(テキスト/画像/音声)
  │    ├─ 作品 CRUD → PostgreSQL
  │    └─ アップロード → R2 / Vercel Blob
  ├─ Stripe Checkout / Customer Portal / Webhook
  └─ 管理画面 (ユーザー・利用量・プラン)
        │
        ▼
[PostgreSQL (Neon)]  [R2 / Blob]  [Stripe]
```

- API キー(AI / Stripe)は**サーバー環境変数のみ**。クライアントに露出させない
- AI 呼び出しは必ずサーバー経由。無料版はエンドポイントごと拒否
- レート制限は Upstash Redis(Vercel KV)でユーザー単位・IP 単位に実施

### 4.1 AI プロバイダーの抽象化

有料版で使う AI は特定ベンダーに固定せず、**プロバイダー抽象化層**を挟む。

```ts
interface TextAiProvider {
  id: string
  generate(req: { system: string; user: string; schema?: JsonSchema }): Promise<{
    text: string
    usage: { inputTokens: number; outputTokens: number }
  }>
}

interface ImageAiProvider {
  id: string
  generate(req: { prompt: string; size: string }): Promise<{ bytes: Buffer; mime: string }>
}
```

- テキスト(校正・設定チェック・本文生成・シミュレーション)
- 画像(人物画像・表紙絵・漫画ページ)
- 音楽(Heavy のみ)

を別インターフェースに分け、**原価テーブルを `config/ai-pricing.ts` に集約**する。
プロバイダー変更・単価改定時はこの設定だけを更新すればよい。

> 注: デスクトップ版は従来どおり持ち込みキー(Sarashina 等)で動作する。
> Web 有料版は商用利用可能な別プロバイダーを利用する(§10)。

### 4.2 候補プロバイダー(2026 年 10 月時点の目安)

| 用途 | 候補 | 商用利用の扱い(要確認) |
|---|---|---|
| テキスト | OpenAI API / Anthropic Claude API / Google Gemini API(Azure OpenAI も可) | いずれも API 利用は商用可。API データは既定で学習に使われないものが多い |
| 画像 | OpenAI Images / Stability AI / Black Forest Labs FLUX / Google Imagen | 生成物の商用利用可否・クレジット表記の要否を規約で確認 |
| 音楽 | ElevenLabs Music 等 | 商用ライセンスの有無を確認 |

- 日本語の校正・生成品質を重視する場合は、テキスト系で日本語評価の高いモデルを選ぶ
- 単価は頻繁に改定されるため、`config/ai-pricing.ts` に「入力/出力トークン単価」「画像 1 枚単価」
  を保持し、管理画面から更新できるようにする
- 動画生成は採用しない(§1)。静止画ベースの簡易アニメは ffmpeg / Canvas でクライアント側処理

---

## 5. データモデル(課金関連)

```sql
-- ユーザー
users (
  id uuid primary key,
  email text unique not null,
  name text,
  created_at timestamptz not null default now()
)

-- サブスクリプション(Stripe が正)
subscriptions (
  user_id uuid primary key references users(id),
  stripe_customer_id text unique not null,
  stripe_subscription_id text unique,
  plan text not null default 'free',        -- free | light | medium | heavy | nova
  status text not null default 'inactive',  -- active | trialing | past_due | canceled | inactive
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
)

-- 月次利用量(クレジット)
usage_periods (
  user_id uuid not null references users(id),
  period_start date not null,               -- 月初
  plan text not null,
  credits_limit bigint not null,
  credits_used bigint not null default 0,
  images_used integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, period_start)
)

-- AI 利用イベント(監査・集計用)
ai_usage_events (
  id uuid primary key,
  user_id uuid not null references users(id),
  feature text not null,                    -- proofread | setting_check | generate | simulate | ...
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  credits bigint not null,
  request_id text unique,                   -- 冪等性
  created_at timestamptz not null default now()
)

-- 作品(クラウド保存)
works (
  id uuid primary key,
  user_id uuid not null references users(id),
  title text not null,
  author text,
  storage_key text,                         -- R2 オブジェクトキー
  size_bytes bigint not null default 0,
  updated_at timestamptz not null default now()
)

-- 決済イベント(Webhook ログ・冪等性)
stripe_events (
  id text primary key,                      -- Stripe event id
  type text not null,
  processed_at timestamptz not null default now()
)
```

- `usage_periods` の加算は `UPDATE ... SET credits_used = credits_used + $1 WHERE ...` の
  原子的更新 + 上限チェックを同一トランザクションで行う
- AI 実行前に「見積クレジット」で予約し、完了後に実測値で補正する(過剰消費防止)

---

## 6. サブスクリプションのライフサイクル

### 6.1 加入

1. ユーザーがプランページで「Light を始める」を押す
2. `POST /api/billing/checkout` → Stripe Checkout Session を作成
   - `mode: 'subscription'`, `price: STRIPE_PRICE_LIGHT`, `customer_email`, `client_reference_id: userId`
3. 決済完了 → `checkout.session.completed` Webhook
4. `subscriptions` を `active` / `light` に更新し、`usage_periods` を初期化

### 6.2 更新・変更・解約

- プラン変更は Stripe Customer Portal で行い、`customer.subscription.updated` で反映
  - アップグレード: 日割り請求(Stripe の proration)
  - ダウングレード: 次回更新日から適用(即時適用は残クレジットの扱いが複雑なため避ける)
- 解約は `cancel_at_period_end = true`。期間終了時に `customer.subscription.deleted` で
  `free` に戻す
- 支払い失敗: `invoice.payment_failed` → `past_due`。Stripe のダニング後に `canceled`

### 6.3 Webhook の扱い

- 署名検証(`stripe.webhooks.constructEvent`)必須
- `stripe_events` に event id を記録し、**冪等**に処理
- 処理失敗時は Stripe の再送に任せる(200 を返さない)

### 6.4 無料トライアル(任意)

- Light に 7 日間のトライアルを付ける場合、AI クレジットは **10,000 に制限**し、
  使い切り型にする(転売・大量利用の防止)
- クレジットカード登録必須。トライアル中の解約は即時 Free へ

---

## 7. 利用量の計測と上限執行

### 7.1 リクエストフロー

```
1. 認証 (Auth.js セッション)
2. entitlement 取得 (plan, status, credits_limit, credits_used)
3. Free / 解約済み / past_due → AI は 403 (コード: PLAN_REQUIRED)
4. 機能フラグ確認 (例: Medium 未満は generate を 403)
5. 残クレジット見積り (プロンプト長から概算) → 不足なら 402 (QUOTA_EXCEEDED)
6. Sarashina API 呼び出し
7. 実測トークンで usage_periods を加算 + ai_usage_events を記録
8. レスポンスに残クレジットを付与
```

- ストリーミング時は完了時に計測(中断された場合は受信済みトークンで概算)
- 同時実行は「見積予約」で制御し、残量を超える並列リクエストを防ぐ

### 7.2 エラーコード

| HTTP | code | 意味 | UI |
|---|---|---|---|
| 401 | UNAUTHENTICATED | 未ログイン | ログイン導線 |
| 403 | PLAN_REQUIRED | プラン不足 | アップグレード導線 |
| 402 | QUOTA_EXCEEDED | クレジット不足 | 追加購入/アップグレード |
| 429 | RATE_LIMITED | レート制限 | 待機メッセージ |
| 413 | STORAGE_EXCEEDED | 容量超過 | 整理/アップグレード |

### 7.3 無料版の制限の実装

- **AI**: サーバー側で全 AI ルートを 403(クレジット 0 と二重防御)
- **作品数 2**: 作品はブラウザ内(IndexedDB)にあるため、**クライアント側で制限**。
  技術的には突破可能だが、無料版にサーバーコストは発生しないため許容する
  - クラウド保存を使う場合はサーバー側で件数チェック(Free は 2 件まで)
- **保存履歴 10 回**: IndexedDB の履歴テーブルで古いものから削除
- **Markdown エクスポート**: ルビ・圏点は HTML (`<ruby>` / `<span>`) で埋め込み、
  プレーン Markdown でも可読な形にする

---

## 8. Stripe 設定

### 8.1 商品・価格

| Product | Price ID(例) | 金額 | 請求 |
|---|---|---|---|
| Novellm Light | `price_light_jpy` | ¥500 | 月額・税込 |
| Novellm Medium | `price_medium_jpy` | ¥3,000 | 月額・税込 |
| Novellm Heavy | `price_heavy_jpy` | ¥10,000 | 月額・税込 |
| Novellm Nova | `price_nova_jpy` | ¥30,000 | 月額・税込 |

- 税込表示のため、Stripe Tax を有効化し「価格に税を含める」設定にする
- 請求書が必要なユーザー向けに Stripe Invoicing を利用
- 環境変数: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_LIGHT` ほか

### 8.2 返金・解約ポリシー(案)

- 月途中の解約は次回更新日まで利用可能。日割り返金は行わない
- 二重課金・障害時の返金は個別対応(Stripe ダッシュボードから)
- 特商法に基づく表記ページを用意(事業者名・所在地・連絡先・販売価格・支払方法・
  引渡時期・返品条件)

---

## 9. 原価・収益シミュレーション(仮定)

| プラン | 月額 | AI 原価(仮) | ストレージ | 決済手数料 | 粗利 | 粗利率 |
|---|---|---|---|---|---|---|
| Light | ¥500 | ¥50 | ¥5 | ¥18 | ¥427 | 85% |
| Medium | ¥3,000 | ¥350 | ¥25 | ¥108 | ¥2,517 | 84% |
| Heavy | ¥10,000 | ¥2,500 | ¥100 | ¥360 | ¥7,040 | 70% |
| Nova | ¥30,000 | ¥12,000 | ¥500 | ¥1,080 | ¥16,420 | 55% |

- AI 原価は採用プロバイダーの従量単価で再計算する(`config/ai-pricing.ts`)
- 画像系は原価変動が大きいため、機能別上限と併用する(動画は非対応)
- 目標: 全体粗利率 75% 以上、Light の解約率 5%/月以下

---

## 10. 法務・規約上の注意(重要)

1. **有料版の AI プロバイダー**: 有料版では Sarashina ではなく、**商用利用・再提供が認められた
   プロバイダー**(OpenAI / Anthropic / Google / 画像生成 API 等)を利用する。
   各プロバイダーの利用規約で「自社サービスへの組み込み」「再販」が許可されているか、
   データの学習利用の有無を確認する
2. **Sarashina の扱い**: デスクトップ版はユーザー自身の API キー(持ち込み)で利用するため
   再許諾には該当しない。Web 有料版では Sarashina を使用しない(利用規約 第16条の再許諾を回避)
3. **データ利用**: 選択したプロバイダーのデータ利用ポリシーをプライバシーポリシーに明記し、
   機密情報の入力を避けるよう注意喚起する。可能なら学習オプトアウトを設定する
4. **特商法**: 特定商取引法に基づく表記、利用規約、プライバシーポリシー、返金ポリシーを公開
5. **消費税**: 税込価格・インボイス対応。Stripe Tax の設定を確認
6. **年齢制限**: 小説執筆サービスだが、AI 生成コンテンツの利用規約・禁止事項を明記
7. **生成コンテンツの権利**: プロバイダーの規約に基づき、生成物の権利・商用利用可否を確認

---

## 11. 実装ロードマップ

| フェーズ | 内容 | 成果物 |
|---|---|---|
| 0 | モノレポ化・共通コア抽出・Stripe 設定 | `packages/core` / `plans.ts` |
| 1 | Web 無料版(Auth・ローカルエディタ・ファイル保存・MD 出力・履歴 10 回・2 作品) | 公開 MVP |
| 2 | Light(クラウド保存・設定チェック・校正・インポート) | 課金開始 |
| 3 | Medium(本文生成・シミュレーション・相関整理) | プラン拡張 |
| 4 | Heavy(画像・漫画・音楽・自動投稿・簡易アニメ) | 高単価化 |
| 5 | Nova(大容量枠・SLA・優先サポート) | 法人向け |

- フェーズ 1 は AI なしのため、サーバーは認証と作品メタデータのみで運用コストを最小化
- フェーズ 2 以降で `usage_periods` / `ai_usage_events` を有効化

---

## 12. 未決事項

- [ ] **有料版の AI プロバイダー選定**(テキスト / 画像 / 音楽)と商用利用条件の確認
- [ ] Light のクレジット基準量(500,000 で妥当か)
- [ ] 無料トライアルの有無と付与クレジット
- [ ] クラウド保存の同期方式(自動同期 / 手動アップロード)
- [ ] 投稿サイト自動投稿の対象(なろう・カクヨム等)と規約確認
- [ ] 画像生成モデルの選定(Sarashina は画像非対応のため別 API が必要)
- [ ] 決済以外の収益(買い切り・単発クレジット購入)の可否
