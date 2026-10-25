# デプロイ手順(Vercel + Neon)

Novellm Web を無料公開するための手順。所要時間は 30〜60 分。

- ホスティング: Vercel(東京リージョン `hnd1`)
- DB: Neon(PostgreSQL)
- 認証: Auth.js(Google ログイン)
- AI: BYOK(ユーザー自身の API キー)

---

## 0. 前提

- GitHub アカウント
- Vercel アカウント
- Neon アカウント
- Google アカウント(Google Cloud Console 用)

---

## 1. GitHub にリポジトリを作る

```sh
cd C:\Users\tatud\projects\novellm-web
gh repo create novellm-web --private --source=. --remote=origin --push
```

- 公開リポジトリにする場合は `--public`
- すでに remote がある場合は `git push -u origin main`

---

## 2. Neon で DB を作る

1. https://neon.tech にログイン
2. 新しいプロジェクトを作成(リージョンは Singapore か Tokyo に近いもの)
3. 接続文字列(pooled)をコピー
   - 例: `postgresql://user:pass@ep-xxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`
4. これが `DATABASE_URL` になる

> スキーマは初回リクエスト時に自動作成される(`ensureSchema`)。
> 手動で適用したい場合は `DATABASE_URL=... pnpm db:push` を実行する。

---

## 3. シークレットを生成する

```sh
# AUTH_SECRET
openssl rand -base64 32
# BYOK_MASTER_KEY
openssl rand -base64 32
```

PowerShell の場合:

```powershell
$b = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Fill($b)
[Convert]::ToBase64String($b)
```

- `AUTH_SECRET`: Auth.js のセッション署名
- `BYOK_MASTER_KEY`: API キーの暗号化(32 バイト base64)。**変更すると保存済みキーが復号できなくなる**

---

## 4. Google OAuth を設定する

1. https://console.cloud.google.com/apis/credentials
2. 「認証情報を作成」→「OAuth クライアント ID」→「ウェブアプリケーション」
3. 承認済みのリダイレクト URI:
   - 本番: `https://<あなたのドメイン>/api/auth/callback/google`
   - Vercel のプレビュー用: `https://<project>-git-main-<team>.vercel.app/api/auth/callback/google`
4. クライアント ID / クライアントシークレットを控える
5. OAuth 同意画面でアプリ名・サポートメール・プライバシーポリシー URL を設定

---

## 5. Vercel にデプロイする

1. https://vercel.com/new で GitHub の `novellm-web` をインポート
2. Framework Preset: **Next.js**(自動検出)
3. 環境変数を設定:

| 変数 | 値 | 必須 |
|---|---|---|
| `AUTH_SECRET` | 生成した値 | ✅ |
| `AUTH_GOOGLE_ID` | Google のクライアント ID | ✅ |
| `AUTH_GOOGLE_SECRET` | Google のクライアントシークレット | ✅ |
| `DATABASE_URL` | Neon の接続文字列 | ✅ |
| `BYOK_MASTER_KEY` | 生成した値 | ✅ |
| `AUTH_URL` | `https://<ドメイン>`(カスタムドメイン時) | 任意 |
| `AUTH_DEV_LOGIN` | 本番では設定しない | - |

4. Deploy を押す
5. 初回アクセス時に DB スキーマが自動作成される

> `vercel.json` でリージョンを `hnd1`(東京)に固定している。

---

## 6. 動作確認

1. `https://<ドメイン>/api/health` を開く
   - `{"ok":true,"env":{...},"db":"ok"}` なら OK
   - `env` の各項目が `true` になっているか確認
2. `https://<ドメイン>/signin` で Google ログイン
3. `/works` で作品作成 → 話作成 → 本文入力 → 自動保存
4. `/settings/ai` で API キーを登録 → 接続テスト
5. AI パネルで校正・生成・設定チェック

---

## 7. カスタムドメイン

1. Vercel の Project Settings → Domains でドメインを追加
2. DNS の CNAME を Vercel に向ける
3. Google OAuth のリダイレクト URI に `https://<ドメイン>/api/auth/callback/google` を追加
4. Vercel の `AUTH_URL` を `https://<ドメイン>` に設定して再デプロイ

---

## 8. 運用上の注意

- **BYOK_MASTER_KEY は絶対に変更しない**(変更すると保存済み API キーが読めなくなる)
- キーはログ・分析に出力されない。Vercel のログにも出さない
- Neon の無料枠は自動停止する場合がある。初回アクセスが遅いときは起動待ち
- バックアップ: Neon のブランチ/スナップショットを定期的に取得
- 利用規約・プライバシーポリシーを公開する(無料でも必要)
- AI の利用料はユーザーとプロバイダーの契約に依存する旨を明記
- 収益化は行わない(Stripe・特商法表記は不要)

---

## 9. トラブルシューティング

| 症状 | 確認 |
|---|---|
| `/api/health` が 500 | `DATABASE_URL` の誤り / Neon の停止 |
| ログインで `Configuration` エラー | `AUTH_SECRET` 未設定 / Google のリダイレクト URI 不一致 |
| 保存時に `relation ... does not exist` | `pnpm db:push` を実行、または再デプロイでスキーマ作成 |
| API キーが復号できない | `BYOK_MASTER_KEY` を変更した可能性 |
| AI が `fetch failed` | プロバイダーの base URL / ネットワーク / キーを確認 |
