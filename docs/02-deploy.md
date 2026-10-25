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
- 利用規約・プライバシーポリシーを公開する(無料でも必要)
- AI の利用料はユーザーとプロバイダーの契約に依存する旨を明記
- 収益化は行わない(Stripe・特商法表記は不要)

---

## 8. トラブルシューティング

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
