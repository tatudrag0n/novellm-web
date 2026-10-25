# デプロイ手順(Cloudflare Workers + D1)

Novellm Web を Cloudflare の無料サブドメイン(`*.workers.dev`)で公開する手順。

- ホスティング: Cloudflare Workers(OpenNext)
- DB: Cloudflare D1(SQLite)
- 認証: Auth.js(Google ログイン / 開発用ログイン)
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

> スキーマは初回リクエスト時に自動作成される(`ensureSchema`)。
> 手動で適用する場合は `wrangler d1 execute novellm-web --remote --file=./schema.sql` を使う。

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

### 公開前の暫定ログイン(開発用)

Google OAuth を設定するまでの間、開発用ログインで入れる。

```sh
"true" | wrangler secret put AUTH_DEV_LOGIN
"<強いパスワード>" | wrangler secret put AUTH_DEV_PASSWORD
```

- ログイン: `/signin` でメール `dev@novellm.local` + 設定したパスワード
- **公開後は Google OAuth を設定し、`AUTH_DEV_LOGIN` を削除すること**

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

## 5. Google OAuth を設定する(公開用)

1. https://console.cloud.google.com/apis/credentials で OAuth クライアントを作成
2. リダイレクト URI:
   - `https://<URL>/api/auth/callback/google`
   - カスタムドメインを使う場合はその URL も追加
3. シークレットを設定:

```sh
"<client id>" | wrangler secret put AUTH_GOOGLE_ID
"<client secret>" | wrangler secret put AUTH_GOOGLE_SECRET
```

4. 開発用ログインを無効化:

```sh
wrangler secret delete AUTH_DEV_LOGIN
wrangler secret delete AUTH_DEV_PASSWORD
```

5. 再デプロイ不要(シークレットは即時反映)

---

## 6. カスタムドメイン(任意)

Cloudflare ダッシュボード → Workers & Pages → `novellm-web` → Settings → Domains & Routes で
独自ドメインを追加する。DNS は Cloudflare 管理のゾーンなら自動で設定される。

Google OAuth のリダイレクト URI に `https://<ドメイン>/api/auth/callback/google` を追加すること。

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
| ログインで Configuration エラー | `AUTH_SECRET` / `AUTH_GOOGLE_*` / リダイレクト URI |
| 保存時に `no such table` | 初回リクエストで `ensureSchema` が走るか確認 |
| API キーが復号できない | `BYOK_MASTER_KEY` を変更した可能性 |
| `fetch failed`(AI) | プロバイダーの base URL / キー / ネットワーク |
| ビルドで symlink エラー(Windows) | `pnpm-workspace.yaml` の `nodeLinker: hoisted` を確認 |
