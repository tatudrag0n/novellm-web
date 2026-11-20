# Novellm Web(無料公開版)

Novellm を**無料で公開する Web サイト**として開発する。
デスクトップ版(Electron)はそのまま残し、Web 版は BYOK(ユーザー自身の API キー)で AI を利用する。

- 収益化は行わない(プラン・課金・Stripe は対象外)
- 技術: Next.js 16 (App Router) + Tailwind + Drizzle + PGlite/PostgreSQL + Vercel
- AI: OpenCode Go / Sarashina / OpenAI / Anthropic / OpenRouter などをユーザーキーで利用

---

## 1. 機能

| 機能 | 状態 |
|---|---|
| 本文エディタ(ルビ・圏点) | 未実装 |
| ブラウザ内保存(IndexedDB) | 未実装 |
| ファイル保存・読み込み | 未実装 |
| Markdown エクスポート | 未実装 |
| 保存履歴 | 未実装 |
| AI プロバイダー設定(BYOK) | **実装済み** |
| API キーの暗号化保存 | **実装済み** |
| 接続テスト | **実装済み** |
| AI 校正・生成 | 未実装 |
| アカウント / クラウド保存 | 実装済み(Auth.js + Cloudflare D1) |

- 作品数・履歴回数の制限は設けない(無料公開のため)
- 無料版でも BYOK なら AI を使える

---

## 2. アーキテクチャ

```
[Browser]
  ├─ エディタ (React + Tiptap)
  ├─ AI パネル(校正・設定チェック・生成)
  └─ 作品・人物・世界観・表現集の UI
        │
        ▼
[Next.js on Cloudflare Workers (OpenNext)]
  ├─ Auth.js + パスキー(WebAuthn)
  ├─ API Route
  │    ├─ BYOK キー復号 → AI プロバイダーへ転送
  │    └─ 作品・話・人物・表現集の CRUD
  └─ 管理画面
        │
        ▼
[Cloudflare D1 (SQLite)]  [Worker Secrets]
```

- ローカル開発は better-sqlite3(`.data/novellm.db`)。本番は D1 バインディング `DB`
- API キーは AES-GCM で暗号化して保存し、画面にはマスク表示のみ
- AI 呼び出しはサーバー経由(CORS・キー露出の回避)

---

## 3. 実装済みの範囲

- `src/lib/crypto/key-vault.ts` — キー暗号化(Web Crypto AES-GCM・バージョン付き)
- `src/lib/byok/` — プロバイダー定義・バリデーション・接続テスト・保存
- `src/app/settings/ai` — プロバイダー設定 UI
- `src/app/api/byok/*` — 一覧・保存・削除・接続テスト
- `src/lib/db/` — Drizzle スキーマと D1 / better-sqlite3 接続
- `src/lib/works` / `characters` / `world` / `expressions` — 各機能のデータ層
- `src/lib/settings/` — 設定集(取り込んだ設定資料)のデータ層
- `src/lib/ai/` — 校正・設定チェック・生成・自動振り分け

### 設定集と AI 自動振り分け
`/works/[id]/settings` で設定資料(`.txt` / `.md`)を取り込み、AI で内容を分類して
人物設定・世界観(用語)・年表・表現集へ保存する。

- 取り込んだ資料は `setting_documents` にそのまま保存する
- `POST /api/ai/distribute` が資料を解析し、保存前の計画(JSON)を返す
- `POST /api/ai/distribute/apply` が計画を検証し、既存と重複する項目を除いて保存する
- 3,000 字ずつに分割して解析し、進捗(1/2 など)を表示する
- 推論モデルでも時間切れにならないよう `reasoning_effort: low` を指定する
- 分類は推論モデルでも安定するよう `max_tokens` を 16,000 にしている

### AIチャットからの設定保存
`/works/[id]/chat` の AI チャットは、人物・世界観（用語）・年表・設定資料を会話から直接保存できる。

- 依頼されたときだけ、AI が返答の末尾に操作ブロックを付ける

  ````text
  ```novellm
  {"actions":[{"type":"character.update","name":"太郎","fields":{"age":"18歳"}}]}
  ```
  ````

- `src/lib/ai/chat-actions.ts` がブロックを検証し、サーバー側でそのまま保存する
- 対象は名前・用語・見出し・資料タイトルで解決し、既存の値に変更分だけを重ねる（送られなかった項目は保持）
- 同名の重複登録、存在しない対象、空の変更は保存せず、結果一覧に「失敗」として返す
- 削除は行わない（手動操作を案内する）。1 回の応答で反映するのは最大 10 件
- 反映結果はチャット内に一覧表示し、画面側の件数・一覧も再読み込みする

### 音声入力(Light 以上)

本文ツールバーの「音声入力」で、ブラウザの Web Speech API(ja-JP)を使って
認識したテキストをカーソル位置に挿入する。サーバーや API キーは使わない。

- Chrome / Edge / Safari で利用できる(Firefox は非対応)
- プラン判定はサーバーから渡した `plan` で行い、Free では鍵付きの導線を表示する

### 表紙・キャラクター画像(Heavy 以上)

- `POST /api/ai/image` が作品(表紙)または人物(キャラクター)の情報から
  テキスト AI で英語の画像プロンプトを作り、画像プロバイダーで生成する
- 画像プロバイダーは `user_api_keys.kind = 'image'` として登録する
  - OpenAI Images … `/images/generations`(例: `gpt-image-1`)
  - OpenRouter Images … `/images`(例: `google/gemini-3.1-flash-image-preview`、`openai/gpt-image-1`)
- 生成画像は Cloudflare KV(`IMAGES`)に保存し、`/api/images/[id]` から
  所有者だけが取得できる。生成直後は KV の反映待ちを避けるためデータ URL を返す
- 同じ作品の表紙、同じ人物の画像は置き換える
- ローカル開発では `.data/images/` に保存する

### AI のプラン上限

運営 AI は月次のトークン/枚数で制限する。BYOK に切り替えた場合は月次枠の対象外。

| プラン | 回/分 | 1 回の最大入力 | テキスト/月 | 画像/月 |
|---|---|---|---|---|
| Free | 10 | 15,000 字 | 2万トークン | 0 |
| Light | 20 | 30,000 字 | 20万トークン | 0 |
| Medium | 30 | 60,000 字 | 80万トークン | 5 枚 |
| Heavy | 40 | 120,000 字 | 200万トークン | 20 枚 |
| Nova | 60 | 200,000 字 | 500万トークン | 50 枚 |

- 回数は `rate_limits`、月次は `ai_usage`(JST の YYYY-MM、毎月リセット)で管理する
- 上限超過は `402 AI_QUOTA_EXCEEDED`
- 画像生成も同じ回数制限に含める

### 運営 AI と BYOK

既定は運営 AI(`users.ai_mode = 'operator'`)。AI 設定で「自分の API キー」に切り替えられる。

- `AI_FREE_*` … Free プランのテキスト(別プロバイダ / 無料モデル)
- `AI_TEXT_*` … Light 以上のテキスト
- `AI_IMAGE_*` … Heavy 以上の画像
- 運営 AI が未設定の場合は、既存の BYOK にフォールバックする
- 運営 AI の利用量と実コストは `ai_usage` に記録する

### 認証

Auth.js の Credentials provider(`id: "passkey"`)と `@simplewebauthn` でパスキー認証を実装している。パスキーが使えない環境向けに、メールアドレス + パスワードでの登録・ログインも併用できる(`id: "password"`、PBKDF2-SHA256、`user_passwords` テーブル)。

PBKDF2 の反復回数は 100,000 回(`MAX_SUPPORTED_ITERATIONS`)に固定する。Cloudflare Workers 本番はこれを超えると `NotSupportedError` を投げて 500 になる。ローカルの Node / workerd には上限が無くテストでは検出できないため、上げないこと。

- 登録: `/api/passkey/register/options` → ブラウザで `navigator.credentials.create` → `/api/passkey/register/verify`
- ログイン: `/api/passkey/login/options` → `navigator.credentials.get` → `/api/passkey/login/verify`
- 検証後は使い捨ての `loginToken`(5 分・1 回限り)を発行し、`signIn("passkey", { loginToken })` でセッションを作る
- 認証情報は `webauthn_credentials`(公開鍵・カウンタ・トランスポート)に保存する
- `/settings/security` でパスキーの一覧・削除と復旧コードの発行ができる(最後の 1 本は削除不可)。同じ画面でパスワードの設定・変更もできる(設定済みなら現在のパスワードが必要)
- パスワードでのログインは、同じアカウント・同じ IP からの試行を 10 分あたり 10 回までに制限する(超過時も未登録・パスワード違いと同じ応答を返す)

#### 復旧コード

端末を失った場合に、パスキーを再登録するための使い捨てコード。

- ログイン後に `/settings/security` で 10 個発行する。平文は一度だけ表示し、DB には SHA-256 のみ保存する
- ログイン画面の「復旧」タブでメールアドレス + コードを入力する
- 確認後、10 分間有効な `recoveryToken` を発行し、新しいパスキーを登録する
- 再登録時は**既存のパスキーをすべて削除**し、新しい 1 本に置き換える(紛失端末の無効化)
- 使用後は残りの復旧コードもすべて破棄する。再度発行が必要
- コードは 1 回限り。使用済みコードの再利用は 400 になる

---

## 4. 公開形態(決定)

**B. アカウントあり** を採用した。Auth.js + Cloudflare D1 で作品・設定をクラウド保存する。
BYOK のため AI 原価は運営に乗らない。Free + 4 段階の有料プラン(Stripe)で収益化する。

---

## 5. ロードマップ

| フェーズ | 内容 |
|---|---|
| 1 | 公開形態の決定(A/B/C) |
| 2 | 認証(Auth.js)またはブラウザ内キー保存 |
| 3 | エディタ(ルビ・圏点)+ IndexedDB 保存 + 保存履歴 |
| 4 | ファイル保存・読み込み + Markdown エクスポート |
| 5 | AI プロキシ(校正・設定チェック・生成) |
| 6 | デプロイ(ドメイン・監視・バックアップ) |

---

## 6. 法務・運用(無料公開)

- 利用規約・プライバシーポリシーを公開(無料でも必要)
- BYOK のため、AI の利用料はユーザーとプロバイダーの契約に依存する旨を明記
- 入力データはユーザーのキーでプロバイダーに送信されることを明示
- キーの暗号化・削除導線・ログ禁止を徹底
- 収益化を行わないため、特商法表記・Stripe・消費税対応は不要
