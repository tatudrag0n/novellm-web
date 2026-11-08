# デプロイ手順(Cloudflare Workers + D1)

Novellm Web を Cloudflare の無料サブドメイン(`*.workers.dev`)で公開する手順。

- ホスティング: Cloudflare Workers(OpenNext)
- DB: Cloudflare D1(SQLite)
- 認証: Auth.js + パスキー(WebAuthn)
- AI: BYOK(ユーザー自身の API キー)

---

## 0. 前提

- Cloudflare アカウント
- Node.js 20 以上 / pnpm
- `wrangler` にログイン済み(`wrangler login`)

---

## 1. D1 データベースを作る

```sh
wrangler d1 create novellm-web
```

表示された `database_id` を `wrangler.jsonc` の `d1_databases` に設定する。

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "novellm-web",
    "database_id": "<表示された ID>"
  }
]
```

> **スキーマはデプロイ前に適用する。**
>
> ```sh
> pnpm db:migrate   # wrangler d1 execute novellm-web --remote --file=./schema.sql
> ```
>
> 以前は初回リクエスト時に DDL を流していたが、D1 では 1 文ごとに往復して
> 新しい Worker インスタンスで 3 秒以上かかったため廃止した。
> ローカル開発(`pnpm dev`)では `schema.sql` から自動作成される。
> `schema.sql` と `src/lib/db/index.ts` の定義の一致はテストで検証している。

---

## 2. シークレットを設定する

```sh
# AUTH_SECRET(32 バイト base64)
openssl rand -base64 32 | wrangler secret put AUTH_SECRET

# BYOK_MASTER_KEY(32 バイト base64)
openssl rand -base64 32 | wrangler secret put BYOK_MASTER_KEY
```

PowerShell の場合:

```powershell
$b = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Fill($b)
[Convert]::ToBase64String($b) | wrangler secret put AUTH_SECRET
```

### パスキーの RP ID / オリジン

パスキーはドメインに紐づく。環境変数を省略した場合の既定値は次のとおり。

| 環境 | RP ID | オリジン |
|---|---|---|
| 本番 | `novellm.mct-official.com` | `https://novellm.mct-official.com` |
| 開発 | `localhost` | `http://localhost:3000` |

別のドメインで公開する場合は Worker の環境変数を設定する。

```sh
"example.com" | wrangler secret put PASSKEY_RP_ID
"https://example.com" | wrangler secret put PASSKEY_ORIGIN
```

> `workers.dev` の URL では、本番用 RP ID(`novellm.mct-official.com`)と一致しないため
> パスキーの登録・ログインはできない。カスタムドメインを使うこと。

---

## 3. ビルドしてデプロイする

```sh
pnpm build:worker   # opennextjs-cloudflare build
wrangler deploy     # Worker を公開
```

成功すると以下のような URL が表示される:

```
https://novellm-web.<アカウント>.workers.dev
```

---

## 4. 動作確認

1. `https://<URL>/api/health` → `{"ok":true,"db":"ok"}`
2. `https://<URL>/signin` でログイン
3. `/works` で作品作成 → 話作成 → 本文入力 → 自動保存
4. `/settings/ai` で API キー登録 → 接続テスト
5. AI パネルで校正・設定チェック・生成

---

## 5. パスキーの使い方

1. `https://<ドメイン>/signin` を開く
2. 「新規登録」タブでメールアドレス(と任意の表示名)を入力
3. 「パスキーを登録」を押し、端末の生体認証(指紋・顔)または PIN で承認
4. 登録後は自動でログインし、`/works` に移動する
5. 次回以降は「ログイン」タブでパスキーを選ぶだけ(メールアドレスは空欄でも可)

補足:

- パスキーは端末・パスワードマネージャーに保存される。秘密鍵がサーバーに送られることはない
- 同じメールアドレスでの二重登録はできない(1 アカウント 1 パスキー)
- 端末を紛失した場合は、そのアカウントにはログインできなくなる
  (現状パスキーの追加登録・復旧機能はない)
- パスキー非対応の環境ではログインできない

---

### 「The operation either timed out or was not allowed.」と出るとき

ブラウザは WebAuthn の失敗を `NotAllowedError` 1 種類に丸めて返すため、この文言だけでは原因が分からない。
上から順に確認する。

1. **パスキーを登録した端末・ブラウザと同じ環境で開いているか**
   - パスキーは「ドメイン + 端末(またはパスワードマネージャー)」に保存される。
   - 別の PC、別のブラウザ、アプリ内ブラウザ(X や Instagram のブラウザ等)、シークレットウィンドウでは見つからない。
   - メールアドレスを入れてログインすると、登録済みのパスキーが無ければ
     「このメールアドレスのパスキーが登録されていません」と出る。この場合は端末側の問題。
2. **URL が `https://novellm.mct-official.com` になっているか**
   - `*.workers.dev` や IP アドレスで開くと、`PASSKEY_RP_ID` / `PASSKEY_ORIGIN` と一致せず失敗する。
   - 画面には「この URL は安全な接続ではありません」と表示される。
3. **端末の画面ロック(生体認証・PIN)が設定されているか**
   - 未設定だと認証器が承認ダイアログを出せず、同じエラーになる。
4. **承認ダイアログを閉じた・時間切れになった**
   - 何も操作しないまま 60 秒ほど経つとこのエラーになる。もう一度ボタンを押す。
5. **登録が途中で失敗したアカウントが残っている**
   - 「新規登録」で同じメールアドレスを再実行すると、パスキーが 1 本も保存されていない行は
     再利用されて登録し直せる(「既に登録されています」で止まらない)。

## 6. カスタムドメイン(任意)

Cloudflare ダッシュボード → Workers & Pages → `novellm-web` → Settings → Domains & Routes で
独自ドメインを追加する。DNS は Cloudflare 管理のゾーンなら自動で設定される。

`wrangler.jsonc` の `routes` に `custom_domain: true` を書いて `wrangler deploy` してもよい。

ドメインを変えたら `PASSKEY_RP_ID` / `PASSKEY_ORIGIN` も合わせて変更する(既存のパスキーは使えなくなる)。

---

## 7. 運用上の注意

- **BYOK_MASTER_KEY は変更しない**(変更すると保存済み API キーが復号できなくなる)
- API キーは AES-GCM で暗号化し、ログ・レスポンスに出さない
- D1 の無料枠: 読み取り 500 万行/日、書き込み 10 万行/日、保存 5GB
- バックアップ: `wrangler d1 export novellm-web --remote --output backup.sql`
- 利用規約・プライバシーポリシー・特定商取引法に基づく表記を公開する
- AI の利用料はユーザーとプロバイダーの契約に依存する旨を明記
- 有料プランを提供する場合は Stripe と法務ページの設定が必要(§8)

---

## 8. 課金(Stripe)

有料プランは Stripe のサブスクリプションで提供する。未設定でもアプリは動き、課金画面は「準備中」になる。

### 8.1 商品と Price を作る

Stripe ダッシュボードで商品を 4 つ作り、月額・年額の Price を登録する(税込)。

| プラン | 月額 | 年額 |
|---|---|---|
| Light | ¥500 | ¥5,000 |
| Medium | ¥1,980 | ¥19,800 |
| Heavy | ¥5,000 | ¥50,000 |
| Nova | ¥10,000 | ¥100,000 |

### 8.2 シークレット

```sh
"sk_live_..." | wrangler secret put STRIPE_SECRET_KEY
"whsec_..." | wrangler secret put STRIPE_WEBHOOK_SECRET
"price_..." | wrangler secret put STRIPE_PRICE_LIGHT_MONTH
"price_..." | wrangler secret put STRIPE_PRICE_LIGHT_YEAR
# Medium / Heavy / Nova も同様に _MONTH / _YEAR を設定
"tatudragon0327@gmail.com" | wrangler secret put BILLING_OWNER_EMAILS
```

### 8.2.1 運営 AI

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

未設定の場合は既存の BYOK にフォールバックする。

### 8.3 Webhook

Stripe → Developers → Webhooks で `https://novellm.mct-official.com/api/billing/webhook` を登録し、
次のイベントを送る。

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.payment_failed`

署名シークレットを `STRIPE_WEBHOOK_SECRET` に設定する。同じイベントは `stripe_events` で冪等に処理する。

### 8.4 法務ページ

`/terms` `/privacy` `/legal` を実装済み。次の環境変数を設定する。

```sh
"事業者名" | wrangler secret put LEGAL_OPERATOR_NAME
"所在地" | wrangler secret put LEGAL_ADDRESS
"電話番号" | wrangler secret put LEGAL_PHONE
"メールアドレス" | wrangler secret put LEGAL_EMAIL
```

### 8.5 プランと制限

| プラン | 作品数 | 保存履歴 | 設定集/AI振り分け | 本文生成 |
|---|---|---|---|---|
| Free | 2 | 10 | - | - |
| Light | 無制限 | 無制限 | ○ | - |
| Medium 以上 | 無制限 | 無制限 | ○ | ○ |

- 運営アカウント(`BILLING_OWNER_EMAILS`)は常に Nova として扱う
- 既存ユーザーは Free になるため、必要なら `subscriptions` に個別の行を追加する

---

## 9. 運用

### CI とバックアップ(GitHub Actions)

- `.github/workflows/ci.yml` — push / PR で typecheck・lint・test
- `.github/workflows/backup.yml` — 毎日 03:00 JST に D1 をエクスポートし、Artifact に 30 日保存

バックアップを動かすには、GitHub リポジトリの Secrets に次を登録する。

- `CLOUDFLARE_API_TOKEN`(D1 の読み取り権限)
- `CLOUDFLARE_ACCOUNT_ID`

### 監視

- Cloudflare ダッシュボード → Workers & Pages → `novellm-web` → Logs で
  `[ai] error` / `[billing] webhook handler failed` を確認できる
- Cloudflare の Notifications で Worker エラー率のアラートをメール通知する
- Stripe の Webhook 失敗通知を有効にする

### レート制限

`rate_limits` テーブルで固定ウィンドウの制限をしている。

| 対象 | 制限 |
|---|---|
| AI(校正・設定チェック・生成・振り分け・画像) | プランごと(Free 20 〜 Nova 100 回/分) |
| 新規登録 | 10 回/10 分/IP |
| ログイン開始 | 30 回/分/IP |
| 復旧コード確認 | 10 回/10 分/IP |

### 画像ストレージ

生成画像は Cloudflare KV の `IMAGES` バインディングに保存する
(バケットは `wrangler kv namespace create novellm-images` で作成済み)。
R2 は未使用。ローカル開発では `.data/images/` に保存する。

### アカウント削除・規約同意

- `/settings/account` から削除できる。有効な契約は Stripe 側で解約してから削除する
- 新規登録時に利用規約・プライバシーポリシーへの同意を必須にし、`users.terms_accepted_at` に記録する
- 既存 DB には `ALTER TABLE users ADD COLUMN terms_accepted_at integer` を一度実行する(適用済み)

---

## 10. トラブルシューティング

| 症状 | 確認 |
|---|---|
| `/api/health` が 500 | `wrangler tail` でログ確認 / D1 バインディング |
| ログインで Configuration エラー | `AUTH_SECRET` / `PASSKEY_RP_ID` / `PASSKEY_ORIGIN` |
| パスキー登録で「不正なオリジン」 | アクセスしているドメインと `PASSKEY_ORIGIN` の一致 |
| パスキー登録で「既に登録されています」 | そのメールアドレスは登録済み。ログインを使う |
| 保存時に `no such table` | 初回リクエストで `ensureSchema` が走るか確認 |
| API キーが復号できない | `BYOK_MASTER_KEY` を変更した可能性 |
| `fetch failed`(AI) | プロバイダーの base URL / キー / ネットワーク |
| ビルドで symlink エラー(Windows) | `pnpm-workspace.yaml` の `nodeLinker: hoisted` を確認 |
