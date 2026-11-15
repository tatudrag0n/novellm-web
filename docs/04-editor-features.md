# 本文エディタの機能(英訳・カタカナ・記法・レイアウト・振り分け・バックアップ)

本文編集画面(`/works/[id]`)のツールバーと関連 API の説明。2026-11-14 追加分。

## 1. 選択範囲を英語に翻訳する

- ツールバー **「英訳」**: 選択範囲の日本語を英語に翻訳し、その場で置き換える(`Ctrl+Z` 1回で戻る)。
- 実装: `src/lib/ai/translate.ts`(サーバー)、`src/lib/ai/translate-client.ts`(`requestEnglishTranslation`)。
- API: `POST /api/ai/translate` `{ text }` → `{ text }`。BYOK プロバイダーがクライアント実行を要求した場合は
  `{ clientCall: true, ... }` を返し、AiPanel と同じ `callAiEndpoint` 経路で実行してから再送する。
- 失敗時は日本語メッセージ(ログイン切れ / レート制限 / 通信 / クォータ / BYOK 未設定)に変換して表示する。

## 2. 英語をカタカナ読みにする / カタカナ読みのルビを振る

- **「カナ」**: 選択範囲の英字をカタカナ読みに置き換える(例: `dragon` → `ドラゴン`)。
- **「カナルビ」**: 本文は変えず、選択範囲の英字にカタカナ読みのルビを振る。
- 実装: `src/lib/text/katakana.ts` の `englishToKatakana()` / `containsLatin()`。
  辞書(約200語) → 綴り規則(無音 e・ダイグラフ・-ed/-ing・促音など)の2段構え。英字以外・全角英字も扱う。
- 作品固有名詞は `englishToKatakana(text, { dictionary })` で上書きできる。
- ルビ/圏点 mark は `src/components/editor/extensions/ruby.ts` / `emph.ts`。

## 3. カクヨム記法・なろう記法

- **貼り付け時の自動変換**: `|基底《ルビ》` / `｜基底《ルビ》` / `《《圏点》》` / なろうの自動ルビ `漢字《かんじ》` を
  含むテキストを貼り付けると、ルビ・圏点 mark 付きの本文に変換して取り込む。
  誤変換防止のため、`《》` だけ(かぎ括弧)では変換しない(`src/lib/notation/detect.ts`)。
- **「記法」ボタン**: 貼り付けた記法テキスト(または選択範囲)を解析して mark に変換する。
  なろう/カクヨムの切り替え、クリップボード読み取りに対応。
- **書き出し**: 作品編集画面の「なろう」「カクヨム」ボタン。`docJsonToNarou` / `docJsonToKakuyomu`
  (`src/lib/works/export.ts`)。圏点は `《《…》》`、ルビは `|基底《ルビ》` で出力する。
- 解析・生成: `src/lib/notation/parse.ts`, `serialize.ts`(`segmentsToPmJson` で ProseMirror JSON へ)。

## 4. ルビ・圏点の付け方を登録して自動で振る

- 登録画面: **`/works/[id]/ruby`**(作品タブ「ルビ・圏点」)。プリセットを複数作り、作品専用/全作品共通を選べる。
  - ルビ対象: 漢字のみ / カタカナのみ / 英字のみ / すべて
  - 圏点スタイル: ゴマ点・丸点・白抜き・なし
  - 語彙辞書(表記→読み)、自動圏点語、最大ルビ長
- 適用: ツールバー **「自動ルビ」** → プリセットを選び「選択範囲に適用」。
  辞書の最長一致でルビを振り、既存のルビは尊重する。作品の世界観用語・人物名の読みも辞書に自動で足される。
  英字にはカタカナ読みを辞書として自動で足す(英語カタカナルビ)。
- API: `GET/POST /api/ruby-presets`, `PATCH/DELETE /api/ruby-presets/[id]`,
  `POST /api/ruby-presets/apply` `{ workId, presetId, segments | text, extraTerms? }` → `{ segments }`。
- DB: `ruby_presets` テーブル(`schema.sql` / `src/lib/db/schema.ts` / `ensureSchema` の3箇所同期)。
  既存プリセットは初回アクセス時に遅延生成される(標準・なろう向け・カクヨム向け・英語カタカナルビ)。

## 5. レイアウト編集

- ツールバー **「レイアウト」** → 縦書き/横書き、フォント(明朝/ゴシック)、文字サイズ、行間、字間、余白、
  段組(1/2段)、1行の文字数、1ページの行数、ページビューを操作。即時プレビュー＋自動保存。
- 保存先: `setting_documents` の1行(`source_name = "__layout__"`、本文が JSON)。DB スキーマ変更なし。
  API: `GET/PUT /api/works/[id]/layout`。設定資料一覧からは除外される(`src/lib/settings/store.ts`)。
- 実装: `src/lib/layout/*`, `src/components/editor/LayoutPanel.tsx`, `src/app/globals.css` の組版ルール。
  CSS 変数と `data-*` 属性を `.novel-editor-container` に付与して反映する(未設定時は従来表示のまま)。

## 6. 本文の自動振り分け(ルール + AI)

- 作品編集画面 **「振り分け」** → 本文を貼り付け/ファイル取込/カクヨムZIP/**設定集から読み込む** → 分割方式(見出し・空行・文字数)・最大文字数・
  種類(話/章/シーン)を選んで分割 → プレビュー(個別除外可) → 「この内容で話を作成」。
- **設定集からの本文取得**: 振り分けパネルの「設定集から読み込む」で資料を選ぶと、その本文を分割対象に読み込む。
  設定集の各資料の「本文として振り分け」からは `/works/[id]?distributeDoc=<id>` で振り分けパネルを開いた状態に遷移する。
- **ルール分割**の見出し検出: `第N話/章/節/部/幕/編`、`#` 見出し、行頭の `◆◇■□●○▲△▼▽★☆※`、前後が空行の短い独立行。
  実装: `src/lib/works/distribute-rule.ts`(`splitText`)。
- **カクヨムのバックアップZIP取込**: 「カクヨムZIP」ボタン(またはパネルへZIPをドロップ)で、カクヨム公式バックアップの
  `about.txt` と `episode_0001.txt`… を読み、各話の題名と本文をそのまま話として作成する。見出し推定を使わないため分割の誤りが出ない。
  実装: `src/lib/kakuyomu/{zip,parse,types}.ts`(依存追加なしのZIPリーダー。無圧縮/deflate対応、ZIP64・暗号化ZIPは非対応)。
- **過分割の抑制**: 短い独立行・記号行(`※注` `★評価` など)・本文中の `第N話` を誤って見出しにしないよう判定を厳格化した。
  前書き/後書き/注記類は本文に含め、本文が空の見出しは連結して空セクションを作らない。実装: `src/lib/works/distribute-rule.ts`。
- **AI 分割**: 「AI分割」ボタン → `POST /api/ai/split`。AI には「どの位置で区切るか」と「話の題」だけを決めさせ
  (`{ sections: [{ title, firstLine }] }`)、本文の切り出しはサーバー側で行うため、**本文が欠落・改変されない**。
  先頭行が見つからない案は捨て、直前が見出し行ならその行頭まで境界を戻す。
  12,000 文字を超える本文はブロックに分けて順に処理し、AI が区切れないブロックはルール分割で補う(`fallback: true`)。
  クライアント実行が必要なプロバイダー(BYOK の Sarashina 等)は `callAiEndpoint` 経由で自動実行される。
  実装: `src/lib/ai/split.ts`, `src/lib/ai/split-prompts.ts`。
- 既存の `/api/ai/distribute` は「設定資料 → 人物・用語・時系列・表現」の構造化用で、本文の話分割とは別物。

## 7. バックアップから簡単にセットアップ

- 書き出し: 作品一覧(`/works`)の「バックアップ」→「バックアップ書き出し」。全作品を JSON でダウンロード。
  作品単品は `GET /api/works/[id]/backup`。
- 復元: `/works` →「バックアップから復元」→ `/works/setup`。ファイル選択 → 内容プレビュー(作品数・話数・本文数・履歴数)
  → 復元モード(新規 / 上書き)→ 確認ダイアログ → 実行 → 結果表示。
- API: `GET /api/works/backup`(書き出し)、`POST /api/works/backup` `{ mode, backup }`(復元、10MB 上限)。
- 形式: `{ version: 1, exportedAt, works: [{ work, units, docs, revisions, characters, worldTerms, timelinePoints, expressions, settingDocuments, rubyPresets? }] }`。
  ID は再採番し、話の親子関係・並び順・履歴・人物などを保って復元する(作品単位で部分失敗を報告)。
- 実装: `src/lib/works/backup.ts`、`src/app/works/setup/page.tsx`。

## 8. AIアシスタント(指示で整える / 本文生成)

本文編集画面の「AI」ボタンで右パネルを開く。タブは **指示 / 生成 / 校正 / 設定**。

### 指示で整える(タブ「指示」)

- 対象(選択範囲 / 本文全体)を選び、日本語で指示を書いて「指示を実行」。結果は**プレビューしてから適用**する。
- **定型整形は通信なし・クォータ非消費で即時**(`src/lib/text/format.ts`):
  - 空行を整える / 空白行を詰めて / 段落の間を1行に
  - 空行を全部消して
  - 行末の空白を消して / 末尾の空白を取り除く
  - 字下げして / 行頭に全角スペースを入れる (indent)
  - 字下げを外して / インデントを削除 (unindent)
  - 段落内の不要な改行を結合 / 折り返しを直して
- 上記に当てはまらない指示(例:「一文が長すぎる所を分割して」「敬体に統一して」)は AI が本文を書き換える。
  `POST /api/ai/assist` `{ text, instruction }` → `{ text, changed, local?, provider?, model? }`。は長い本文は
  AI 2万文字 / ローカル20万文字まで。BYOK のクライアント実行(Sarashina 等)にも対応。

### 本文生成(タブ「生成」)

- 指示(例: 主人公が雨の街を歩きながら昔のことを思い出す場面)から本文を生成し、**カーソル位置に挿入**できる。
- 生成の種類: **続きを書く**(直前の文と自然につなげる) / **場面を書く**(新しい場面として書き出す)
- 長さ: 短め(約400字) / 標準(約800字) / 長め(約1600字)
- **人物・世界観を参照する**: 作品の人物(最大20件)と世界観用語(最大30件)をプロンプトに含め、設定に矛盾しない文章にする
- `POST /api/ai/generate` `{ unitId, instruction, mode?, length?, useContext? }` → `{ text, provider, model }`
  (文脈は本文末尾 6000 文字。既存リクエストはそのまま動く後方互換)



- 本番 D1 には `ruby_presets` テーブルが必要。次のどちらかで適用する。
  - **ターミナルで実行**(推奨): `cd novellm-web` → `pnpm db:migrate`(`wrangler d1 execute novellm-web --remote --file=./schema.sql`)
  - **新規テーブルだけ適用**: `npx wrangler d1 execute novellm-web --remote --file=./migrations/0001_add_ruby_presets.sql`
  - どちらも `IF NOT EXISTS` なので既存テーブルは無傷。
- **Cloudflare ダッシュボードの D1 コンソールには SQL だけを貼る**。`pnpm db:migrate` のようなコマンド行を貼ると
  `near "pnpm": syntax error at offset 0` になる(コマンドはシェルで実行するもの)。
- 適用後の確認:
  `npx wrangler d1 execute novellm-web --remote --command "SELECT name FROM sqlite_master WHERE type='table' AND name='ruby_presets'"`
- レイアウト設定・プリセットは追加のマイグレーション不要(既存テーブルを使用)。

## 検証

- `pnpm typecheck` / `pnpm test`(556件) / `pnpm build` すべて green。
- 主要ロジックは単体テストで固定: `src/lib/notation/*.test.ts`, `src/lib/ruby/annotate.test.ts`,
  `src/lib/editor/annotation.test.ts`, `src/lib/text/katakana.test.ts`, `src/lib/layout/layout.test.ts`,
  `src/lib/works/distribute-rule.test.ts`, `src/lib/works/backup.test.ts`。
