# Novellm Web 収益化設計(BYOK 版)

Novellm を Web サービスとして公開し、無料版 + 4 段階の有料プランで収益化するための設計。
**AI は全プラン BYOK(ユーザー自身の API キー)** とし、運営は AI 原価を負担しない。
デスクトップ版も従来どおり持ち込みキーで動作する。

- 対象: Web 版(新規) / デスクトップ版(既存)
- 技術スタック: Next.js (App Router) + Tailwind + Drizzle + PostgreSQL + Stripe + Vercel
- 決済: Stripe サブスクリプション(JPY・月額/年額)
- AI: Sarashina / OpenAI / Anthropic / OpenRouter 等をユーザーキーで利用

---

## 1. プラン定義

| プラン | 月額(税込) | 年額(税込) | 作品数 | クラウド容量 | 主な機能 |
|---|---|---|---|---|---|
| Free | ¥0 | - | 2 | 0(ローカルのみ) | ブラウザ内保存・ファイル保存・Markdown 出力・保存履歴 10 回・BYOK AI |
| Light | ¥500 | ¥5,000 | 無制限 | 100 MB | クラウド保存・同期・履歴無制限・設定チェック・校正・自動インポート |
| Medium | ¥1,980 | ¥19,800 | 無制限 | 500 MB | Light + 本文生成・キャラクターシミュレーション・自動相関整理・バージョン履歴 |
| Heavy | ¥5,000 | ¥50,000 | 無制限 | 2 GB | Medium + 人物画像・表紙絵・漫画風出力・イメージソング・投稿サイト自動投稿 |
| Nova | ¥10,000 | ¥100,000 | 無制限 | 10 GB | Heavy + 大容量・優先サポート |

- **AI 利用量のクレジット制は廃止**。AI の原価はユーザー負担(各自の API キー)なので、
  運営側の従量コストはゼロ。プランは**保存容量とアプリ機能**で差別化する
- 年払いは**2 か月分無料**(約 16.7% 割引)
- 表示価格は税込。インボイス制度対応のため Stripe Tax / Stripe Invoicing を利用する
- **動画生成は非対応**。Heavy の「イメージアニメ」は、静止画をパン/ズーム/テキストで動かす
  簡易アニメをクライアント側で生成する場合のみ対応する(AI 原価ゼロ)

---

## 2. BYOK(AI キー持ち込み)の設計

### 2.1 対象プロバイダー

| 用途 | 対応プロバイダー(例) | 備考 |
|---|---|---|
| テキスト | **OpenCode Go** / Sarashina / OpenAI / Anthropic / Google Gemini / OpenRouter / LM Studio / Ollama | OpenAI 互換 API を基本にする |
| 画像 | OpenAI Images / FLUX(BFL) / Stability AI | プロバイダーごとにアダプターを用意 |
| 音楽 | ElevenLabs 等 | 必要に応じて追加 |

**OpenCode Go**(`https://opencode.ai/zen/go/v1`)は 3 つのプロトコルが混在する点に注意。

| プロトコル | パス | モデル例 |
|---|---|---|
| OpenAI Chat Completions | `/chat/completions` | `deepseek-v4.1-flash`, `kimi-k3`, `glm-5.3`, `mimo-v2.5-pro` |
| Anthropic Messages | `/messages` | `claude-haiku-5-5`, `minimax-m3`, `qwen3.8-max` |
| OpenAI Responses | `/responses` | `gpt-6-luna`, `grok-4.7` |

- 初期実装は **OpenAI Chat Completions のモデルだけ**対応し、Anthropic / Responses は後続で追加する
- モデル一覧は `GET https://opencode.ai/zen/go/v1/models` から取得できる
- 認証は `Authorization: Bearer <API_KEY>`(OpenCode Go のコンソールで発行)
- デスクトップ版と同じ「OpenAI 互換 provider」の考え方を Web にも移植する
- ユーザーは設定画面で「プロバイダー / base URL / モデル / API キー」を登録する
- 接続テスト・モデル一覧取得・プリセット(OpenCode Go / Sarashina / OpenAI / Anthropic / OpenRouter 等)を用意する

### 2.2 キーの保管(常に暗号化保存)

- **保存時に必ず暗号化**する。平文で DB・ログ・分析イベントに残さない
- 方式: エンベロープ暗号化
  - ユーザーごとのデータキーを生成し、KMS(または Vercel の環境シークレット + AES-256-GCM)で包む
  - DB には `encrypted_key` と `key_version` のみ保存
  - 復号は AI 呼び出しの瞬間だけメモリ上で行い、レスポンス後に破棄
- 画面表示はマスク(`sk-…7f3a`)。再表示は不可(再入力で更新)
- 退会・キー削除時は即座に削除し、バックアップからも除外する
- 漏洩疑い時はユーザーがキーを無効化できる導線を用意する

### 2.3 リクエスト経路

```
[Browser] → [Next.js API] → [プロバイダー API]
                ↑ ユーザーのキーを復号してヘッダーに付与
```

- ブラウザから直接プロバイダーを叩かず、**サーバー経由**にする(CORS・キー露出の回避)
- サーバーはキーをログに残さない。エラー時もマスクする
- ユーザー単位・IP 単位のレート制限をかけ、キーの大量利用を防ぐ
- 利用ログは「いつ・どの機能・何トークン」だけを記録し、本文・キーは保存しない

### 2.4 課金との関係

- AI の利用量は**課金に影響しない**(ユーザーがプロバイダーに直接支払う)
- プランは「保存容量・同期・機能」で差別化する
- 将来、運営 AI を提供する場合は別プラン(クレジット制)として追加できる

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
| BYOK AI(校正・設定チェック) | ○ | ○ | ○ | ○ | ○ |
| クラウド保存・同期 | - | ○ | ○ | ○ | ○ |
| 自動データインポート | - | ○ | ○ | ○ | ○ |
| 本文生成 | - | - | ○ | ○ | ○ |
| キャラクターシミュレーション | - | - | ○ | ○ | ○ |
| 自動相関整理 | - | - | ○ | ○ | ○ |
| バージョン履歴 | - | - | ○ | ○ | ○ |
| 人物画像・表紙絵 | - | - | - | ○ | ○ |
| 漫画風出力 | - | - | - | ○ | ○ |
| イメージソング | - | - | - | ○ | ○ |
| 投稿サイト自動投稿 | - | - | - | ○ | ○ |
| 優先サポート | - | - | - | - | ○ |

- AI 機能はすべて BYOK。**無料でも自分のキーがあれば AI を使える**
- 有料プランの価値は「クラウド保存・同期」「履歴・バージョン管理」「画像・音楽・投稿連携」
- 無料版の作品数 2 は IndexedDB 保存のためクライアント側制限(突破可能だが許容)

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
  │    ├─ 認可チェック (プラン・機能フラグ)
  │    ├─ BYOK キー復号 → AI プロバイダーへ転送
  │    ├─ 作品 CRUD → PostgreSQL
  │    └─ アップロード → R2 / Vercel Blob
  ├─ Stripe Checkout / Customer Portal / Webhook
  └─ 管理画面 (ユーザー・利用状況)
        │
        ▼
[PostgreSQL (Neon)]  [KMS/Secrets]  [R2 / Blob]  [Stripe]
```

- プロバイダー API キー(運営の Stripe キー等)はサーバー環境変数のみ
- ユーザーの AI キーは暗号化して DB に保存し、利用時のみ復号
- レート制限は Upstash Redis(Vercel KV)でユーザー単位・IP 単位に実施

### 4.1 AI アダプター

```ts
interface TextAiProvider {
  id: string
  test(key: string): Promise<boolean>
  generate(req: {
    key: string
    baseUrl: string
    model: string
    system: string
    user: string
    schema?: JsonSchema
  }): Promise<{ text: string; usage: { inputTokens: number; outputTokens: number } }>
}
```

- OpenAI 互換(Sarashina / OpenAI / OpenRouter / LM Studio / Ollama)を 1 実装で扱う
- Anthropic / Gemini は専用アダプター
- 画像・音楽はプロバイダーごとにアダプターを追加
- モデル名・単価はユーザー設定なので、運営側の原価計算は不要

---

## 5. データモデル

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
  interval text not null default 'month',   -- month | year
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
)

-- ユーザーの AI キー(暗号化)
user_api_keys (
  id uuid primary key,
  user_id uuid not null references users(id) on delete cascade,
  provider text not null,                   -- sarashina | openai | anthropic | openrouter | ...
  label text,
  base_url text,
  model text,
  encrypted_key bytea not null,
  key_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider, label)
)

-- AI 利用ログ(課金ではなく監査・レート制限用。本文・キーは保存しない)
ai_request_logs (
  id uuid primary key,
  user_id uuid not null references users(id),
  provider text not null,
  feature text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  status text not null,                     -- ok | error | rate_limited
  created_at timestamptz not null default now()
)

-- 作品(クラウド保存)
works (
  id uuid primary key,
  user_id uuid not null references users(id),
  title text not null,
  author text,
  storage_key text,
  size_bytes bigint not null default 0,
  updated_at timestamptz not null default now()
)

-- 決済イベント(Webhook ログ・冪等性)
stripe_events (
  id text primary key,
  type text not null,
  processed_at timestamptz not null default now()
)
```

- `user_api_keys` は `user_id` 単位で削除(CASCADE)。退会時に確実に消える
- `ai_request_logs` は本文・プロンプト・キーを含めない

---

## 6. サブスクリプションのライフサイクル

### 6.1 加入

1. ユーザーがプランページで「Light を始める」を押す
2. 月払い/年払いを選択し、`POST /api/billing/checkout` → Stripe Checkout Session を作成
   - 月払い: `price: STRIPE_PRICE_LIGHT`
   - 年払い: `price: STRIPE_PRICE_LIGHT_ANNUAL`
   - 共通: `mode: 'subscription'`, `customer_email`, `client_reference_id: userId`
3. 決済完了 → `checkout.session.completed` Webhook
4. `subscriptions` を `active` / `light` / `interval` に更新

### 6.2 更新・変更・解約

- プラン変更は Stripe Customer Portal で行い、`customer.subscription.updated` で反映
  - アップグレード: 日割り請求(Stripe の proration)
  - ダウングレード: 次回更新日から適用
  - 月払い ⇄ 年払いの切り替えも Portal で可能
- 解約は `cancel_at_period_end = true`。期間終了時に `free` に戻す
- 支払い失敗: `invoice.payment_failed` → `past_due`。Stripe のダニング後に `canceled`

### 6.3 Webhook の扱い

- 署名検証(`stripe.webhooks.constructEvent`)必須
- `stripe_events` に event id を記録し、**冪等**に処理
- 処理失敗時は Stripe の再送に任せる(200 を返さない)

### 6.4 無料トライアル(任意)

- Light に 7 日間のトライアルを付ける場合、クレジットカード登録必須
- トライアル中の解約は即時 Free へ

---

## 7. 制限とレート制限

BYOK のため AI クレジットの計測は不要だが、**キーの濫用・事故を防ぐ**ための制限は必要。

| 制限 | 内容 |
|---|---|
| レート制限 | ユーザーあたり 20 リクエスト/分、同時 2 実行 |
| 1 リクエスト上限 | 入力 100k トークン / 出力 16k トークン(設定で変更可) |
| ストレージ | プラン容量を超えた保存・アップロードは 413 |
| 作品数 | Free は 2 件(クライアント側 + クラウド側でチェック) |
| 履歴 | Free は 10 回、有料は無制限 |

### 7.1 エラーコード

| HTTP | code | 意味 | UI |
|---|---|---|---|
| 401 | UNAUTHENTICATED | 未ログイン | ログイン導線 |
| 403 | PLAN_REQUIRED | プラン不足 | アップグレード導線 |
| 402 | KEY_REQUIRED | API キー未設定 | キー設定導線 |
| 429 | RATE_LIMITED | レート制限 | 待機メッセージ |
| 413 | STORAGE_EXCEEDED | 容量超過 | 整理/アップグレード |

---

## 8. Stripe 設定

### 8.1 商品・価格

| Product | Price ID(例) | 金額 | 請求 |
|---|---|---|---|
| Novellm Light(月) | `price_light_jpy` | ¥500 | 月額・税込 |
| Novellm Light(年) | `price_light_annual_jpy` | ¥5,000 | 年額・税込 |
| Novellm Medium(月) | `price_medium_jpy` | ¥1,980 | 月額・税込 |
| Novellm Medium(年) | `price_medium_annual_jpy` | ¥19,800 | 年額・税込 |
| Novellm Heavy(月) | `price_heavy_jpy` | ¥5,000 | 月額・税込 |
| Novellm Heavy(年) | `price_heavy_annual_jpy` | ¥50,000 | 年額・税込 |
| Novellm Nova(月) | `price_nova_jpy` | ¥10,000 | 月額・税込 |
| Novellm Nova(年) | `price_nova_annual_jpy` | ¥100,000 | 年額・税込 |

- 年額は「2 か月分無料」(月額 × 10)
- 税込表示のため、Stripe Tax を有効化し「価格に税を含める」設定にする
- 請求書が必要なユーザー向けに Stripe Invoicing を利用

### 8.2 返金・解約ポリシー(案)

- 月途中の解約は次回更新日まで利用可能。日割り返金は行わない
- 二重課金・障害時の返金は個別対応
- 特商法に基づく表記ページを用意(事業者名・所在地・連絡先・販売価格・支払方法・
  引渡時期・返品条件)

---

## 9. 原価・収益シミュレーション

| プラン | 月額 | AI 原価 | ストレージ | 決済手数料 | 粗利 | 粗利率 |
|---|---|---|---|---|---|---|
| Light | ¥500 | ¥0 | ¥0.3 | ¥18 | ¥482 | 96% |
| Medium | ¥1,980 | ¥0 | ¥1.5 | ¥71 | ¥1,908 | 96% |
| Heavy | ¥5,000 | ¥0 | ¥6 | ¥180 | ¥4,814 | 96% |
| Nova | ¥10,000 | ¥0 | ¥30 | ¥360 | ¥9,610 | 96% |

- AI 原価はユーザー負担のためゼロ。粗利はほぼストレージと決済手数料だけで決まる
- 画像・音楽の生成もユーザーキーなので、運営コストは増えない
- 目標: 粗利率 90% 以上、Light の解約率 5%/月以下

---

## 10. 法務・規約上の注意(重要)

1. **BYOK の位置づけ**: ユーザー自身の API キーで各プロバイダーを利用するため、
   運営が Sarashina 等を「再提供」する構成ではない。ただし、各プロバイダーの規約は
   ユーザーとプロバイダーの間で適用されることを利用規約・プライバシーポリシーに明記する
2. **Sarashina の再許諾**: BYOK なら第16条の再許諾には該当しにくいが、最終判断は
   SB Intuitions に確認する。Web サービスが Sarashina 連携を「提供」していると見られる
   可能性があるため、必要なら事前相談する
3. **データの取り扱い**: 入力データはユーザーのキーでプロバイダーに送信される。
   プロバイダーごとの学習利用・保存場所をユーザーに明示し、同意を得る
4. **キーの安全管理**: 暗号化保存・アクセス制御・ログ禁止・削除導線を整備し、
   プライバシーポリシーに記載する
5. **特商法**: 特定商取引法に基づく表記、利用規約、プライバシーポリシー、返金ポリシーを公開
6. **消費税**: 税込価格・インボイス対応。Stripe Tax の設定を確認
7. **生成コンテンツの権利**: プロバイダーの規約に基づき、生成物の権利・商用利用可否を確認

---

## 11. 実装ロードマップ

| フェーズ | 内容 | 成果物 |
|---|---|---|
| 0 | モノレポ化・共通コア抽出・Stripe 設定 | `packages/core` / `plans.ts` |
| 1 | Web 無料版(Auth・ローカルエディタ・ファイル保存・MD 出力・履歴 10 回・2 作品・BYOK 設定) | 公開 MVP |
| 2 | Light(クラウド保存・同期・履歴無制限・設定チェック・校正) | 課金開始 |
| 3 | Medium(本文生成・シミュレーション・相関整理・バージョン履歴) | プラン拡張 |
| 4 | Heavy(画像・漫画・音楽・自動投稿・簡易アニメ) | 高単価化 |
| 5 | Nova(大容量・優先サポート) | 上位プラン |

- フェーズ 1 は AI 原価ゼロのため、サーバーは認証・保存・BYOK プロキシのみ
- クレジット計測・課金連動が不要なので、フェーズ 2 以降もシンプル

---

## 12. 未決事項

- [ ] **BYOK の対象プロバイダー**(初期は Sarashina / OpenAI / OpenRouter の 3 つに絞るか)
- [ ] キー暗号化の実装方式(KMS / AES-256-GCM + 環境シークレット)
- [ ] 無料版の BYOK を許可するか(許可する場合、レート制限を厳しめにする)
- [ ] 価格の妥当性(Light ¥500 / Medium ¥1,980 / Heavy ¥5,000 / Nova ¥10,000)
- [ ] 年払いの返金・途中解約の扱い
- [ ] クラウド保存の同期方式(自動同期 / 手動アップロード)
- [ ] 投稿サイト自動投稿の対象(なろう・カクヨム等)と規約確認
- [ ] 将来、運営 AI(クレジット制)を追加するか
