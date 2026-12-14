/**
 * カクヨムのバックアップ ZIP の中身を解析する。
 *
 * about.txt は実際のバックアップでは episode と同じ「【見出し】」形式
 * （【紹介文（4行）】のように括弧付きの見出しもある）。旧来の「項目名 値」形式も読める。
 * 紹介文・タグ・目次だけが複数行になる。
 * episode_0001.txt … は「【見出し】」形式で、本文だけが例外扱い(見出し以降のすべて)になる。
 * 見出しの推定はしないので、本文中の記号や空行をそのまま保てる。
 */

import type {
  KakuyomuAbout,
  KakuyomuEpisode,
  KakuyomuSegment,
  KakuyomuZipResult,
} from "./types";

/** about.txt の既知の項目名。値が複数行になるのは 紹介文 / タグ / 目次 だけ。 */
const ABOUT_KEYS = [
  "タイトル",
  "作者名",
  "連載状態",
  "作品種別",
  "長編・短編",
  "種別",
  "形式",
  "ジャンル",
  "キャッチコピー",
  "セルフレイティング",
  "紹介文の行数",
  "紹介文",
  "タグ",
  "イメージカラー",
  "作成日時",
  "公開日時",
  "更新日時",
  "文字数（公開済みのみ）",
  "文字数（下書き含む）",
  "文字数(公開済みのみ)",
  "文字数(下書き含む)",
  "文字数",
  "目次",
] as const;

/** 長い項目名から先に照合する(「紹介文の行数」を「紹介文」と誤認しないため) */
const ABOUT_KEYS_BY_LENGTH = [...ABOUT_KEYS].sort((a, b) => b.length - a.length);

/** episode_XXXX.txt の既知の見出しラベル。ここに無い【…】は本文の一部として扱う。 */
const EPISODE_HEADING_LABELS = new Set<string>([
  "タイトル",
  "公開状態",
  "作成日時",
  "公開日時",
  "更新日時",
  "文字数",
  "本文",
]);

/** 本文の見出し(【本文（308行）】など)。ここから末尾まではすべて本文。 */
const EPISODE_BODY_LABEL = "本文";

/** 【タイトル】形式の見出し行。全角/半角の括弧内は無視してラベルを判定する。 */
const EPISODE_HEADING_PATTERN = /^【([^】]+)】[ \t\u3000]*$/u;

const EPISODE_FILE_PATTERN = /^episode_(\d+)\.txt$/i;

function normalizeText(text: string): string {
  // BOM と CRLF を落としてから行単位で扱う
  return text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

function firstNonBlankLine(lines: string[] | undefined): string {
  if (!lines) return "";
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed !== "") return trimmed;
  }
  return "";
}

/** 「項目名 値」形式の行を項目名と値に分ける。項目名でなければ null。 */
function matchAboutKey(line: string): { key: string; value: string } | null {
  for (const key of ABOUT_KEYS_BY_LENGTH) {
    if (line === key) return { key, value: "" };
    if (!line.startsWith(key)) continue;
    const rest = line.slice(key.length);
    // 項目名の直後は区切り(半角/全角スペース)でなければ別の項目名の一部
    if (rest.startsWith(" ") || rest.startsWith("\u3000") || rest.startsWith("\t")) {
      return { key, value: rest.trim() };
    }
  }
  return null;
}

/** 行末の余分な空行・空白だけを落とす(先頭の字下げは保持する) */
function trimLines(lines: string[]): string[] {
  const out = [...lines];
  while (out.length > 0 && out[0].trim() === "") out.shift();
  while (out.length > 0 && out[out.length - 1].trim() === "") out.pop();
  return out;
}

export function parseKakuyomuAbout(text: string): KakuyomuAbout {
  const lines = normalizeText(text).split("\n");
  const buckets = new Map<string, string[]>();
  let currentKey: string | null = null;

  for (const line of lines) {
    // 実際のバックアップ形式: 【タイトル】/【紹介文（4行）】のような見出し行
    const heading = EPISODE_HEADING_PATTERN.exec(line);
    if (heading) {
      const rawLabel = heading[1].trim();
      // 「紹介文（4行）」→「紹介文」、「紹介文(1行)」→「紹介文」
      const label = rawLabel.replace(/[（(][^）)]*[）)]/gu, "").trim();
      // 既知の項目名だけを見出しとして扱う（紹介文中の【…】行を誤認しない）
      if ((ABOUT_KEYS as readonly string[]).includes(label)) {
        currentKey = label;
        if (!buckets.has(label)) buckets.set(label, []);
        continue;
      }
    }
    const matched = matchAboutKey(line);
    if (matched) {
      currentKey = matched.key;
      const bucket = buckets.get(matched.key);
      if (!bucket) {
        buckets.set(matched.key, matched.value === "" ? [] : [matched.value]);
      } else if (matched.value !== "") {
        bucket.push(matched.value);
      }
      continue;
    }
    // 値が続く行は現在の項目へ足す。
    // 紹介文・タグ・目次は複数行の値なので、次の項目名が現れるまで行を集める。
    // 単一値の項目も同じ扱いにしておくと、値が次行以降に折り返されていても読める。
    if (currentKey !== null) {
      buckets.get(currentKey)?.push(line);
    }
  }

  const descriptionLines = trimLines(buckets.get("紹介文") ?? []);
  const declaredDescriptionLines = Number.parseInt(firstNonBlankLine(buckets.get("紹介文の行数")), 10);
  const description =
    Number.isFinite(declaredDescriptionLines) && declaredDescriptionLines > 0
      ? descriptionLines.slice(0, declaredDescriptionLines).join("\n")
      : descriptionLines.join("\n");

  const tags: string[] = [];
  for (const line of buckets.get("タグ") ?? []) {
    const trimmed = line.trim();
    if (trimmed === "") continue;
    // 先頭の「- 」「・」などの箇条書き記号を落とす
    const value = trimmed.replace(/^[-－—–・•*]+\s*/u, "").trim();
    if (value !== "") tags.push(value);
  }

  const toc = (buckets.get("目次") ?? []).map((line) => line.trim()).filter((line) => line !== "");

  const serialStatus = firstNonBlankLine(buckets.get("連載状態"));
  const lengthHints = ["作品種別", "長編・短編", "種別", "形式", "連載状態"]
    .map((key) => firstNonBlankLine(buckets.get(key)))
    .join(" ");
  const lengthType =
    lengthHints.includes("短編") || tags.includes("短編")
      ? ("short" as const)
      : lengthHints.includes("長編") || tags.includes("長編")
        ? ("long" as const)
        : null;

  return {
    title: firstNonBlankLine(buckets.get("タイトル")),
    authorName: firstNonBlankLine(buckets.get("作者名")),
    genre: firstNonBlankLine(buckets.get("ジャンル")),
    serialStatus,
    lengthType,
    catchphrase: firstNonBlankLine(buckets.get("キャッチコピー")),
    description,
    tags,
    toc,
  };
}

/** 【本文（N行）】のような見出し行から既知ラベルを取り出す。既知でなければ null。 */
function episodeHeadingLabel(line: string): string | null {
  const matched = EPISODE_HEADING_PATTERN.exec(line);
  if (!matched) return null;
  // 「本文（308行）」→「本文」
  const label = matched[1].replace(/[（(][^）)]*[）)]/gu, "").trim();
  return EPISODE_HEADING_LABELS.has(label) ? label : null;
}

/** 「2026-12-14 18:00:06（+09:00）」形式を ISO 文字列へ。解釈できなければ null */
export function parseKakuyomuDateTime(value: string): string | null {
  const matched =
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?\s*(?:[（(]([+-]\d{2}):?(\d{2})[）)])?/.exec(
      value.trim(),
    );
  if (!matched) return null;
  const [, y, mo, d, h, mi, sec, tzH, tzM] = matched;
  const offset = tzH ? `${tzH}:${tzM}` : "+09:00";
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${sec ?? "00"}${offset}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * 【公開状態】の表記から取り込み後の公開状態を決める。
 * 公開済だけを即時公開にし、下書き・不明は非公開（安全側）。
 * 予約公開は公開状態＋未来の publishAt で、時刻が来るまで公開側に出ない。
 * 予約日時が読めない予約公開は非公開のままにする（勝手に日時を決めない）。
 */
export function kakuyomuVisibilityOf(
  status: string | null,
  publishedAt: string | null,
  now = new Date(),
): { visibility: "public" | "private"; publishAt: string | null } {
  const value = (status ?? "").trim();
  if (value.includes("予約")) {
    if (publishedAt && new Date(publishedAt).getTime() > now.getTime()) {
      return { visibility: "public", publishAt: publishedAt };
    }
    // 予約時刻が過去なら公開済みとみなす。読めなければ非公開のまま
    return publishedAt
      ? { visibility: "public", publishAt: null }
      : { visibility: "private", publishAt: null };
  }
  if (value === "公開済" || value === "公開" || value.startsWith("公開済")) {
    return { visibility: "public", publishAt: null };
  }
  return { visibility: "private", publishAt: null };
}

export function parseKakuyomuEpisode(text: string): KakuyomuEpisode {
  const lines = normalizeText(text).split("\n");
  const sections = new Map<string, string[]>();
  let currentLabel: string | null = null;
  let currentLines: string[] = [];
  let bodyLines: string[] | null = null;

  const flush = (): void => {
    if (currentLabel === null) return;
    if (!sections.has(currentLabel)) sections.set(currentLabel, currentLines);
    currentLabel = null;
    currentLines = [];
  };

  for (const line of lines) {
    if (bodyLines === null) {
      const label = episodeHeadingLabel(line);
      if (label !== null) {
        flush();
        if (label === EPISODE_BODY_LABEL) {
          // 本文の見出し以降はすべて本文(中に【…】があっても本文として残す)
          bodyLines = [];
          continue;
        }
        currentLabel = label;
        continue;
      }
    }
    if (bodyLines !== null) bodyLines.push(line);
    else if (currentLabel !== null) currentLines.push(line);
  }
  flush();

  const title = firstNonBlankLine(sections.get("タイトル"));
  const published = firstNonBlankLine(sections.get("公開状態"));
  const publishedAtRaw = firstNonBlankLine(sections.get("公開日時"));
  const body = bodyLines === null ? "" : trimLines(bodyLines).join("\n");

  return {
    title,
    body,
    published: published === "" ? null : published,
    publishedAt: publishedAtRaw === "" ? null : parseKakuyomuDateTime(publishedAtRaw),
  };
}

function emptyAbout(): KakuyomuAbout {
  return {
    title: "",
    authorName: "",
    genre: "",
    serialStatus: "",
    lengthType: null,
    catchphrase: "",
    description: "",
    tags: [],
    toc: [],
  };
}

/** エントリ名から「ディレクトリを除いたファイル名」を取り出す(区切りは / と \ の両対応) */
function baseNameOf(name: string): string {
  const normalized = name.replace(/\\/g, "/");
  const index = normalized.lastIndexOf("/");
  return index === -1 ? normalized : normalized.slice(index + 1);
}

export function kakuyomuZipToSegments(entries: { name: string; text: string }[]): KakuyomuZipResult {
  let about = emptyAbout();
  let aboutFound = false;
  const episodes: { no: number; order: number; text: string }[] = [];

  for (const entry of entries) {
    const baseName = baseNameOf(entry.name);
    if (!aboutFound && baseName.toLowerCase() === "about.txt") {
      about = parseKakuyomuAbout(entry.text);
      aboutFound = true;
      continue;
    }
    const matched = EPISODE_FILE_PATTERN.exec(baseName);
    if (!matched) continue;
    const episodeNo = Number.parseInt(matched[1], 10);
    if (!Number.isFinite(episodeNo)) continue;
    episodes.push({ no: episodeNo, order: episodes.length, text: entry.text });
  }

  // 話番号の昇順(同じ番号なら ZIP 内の並び順)で並べる
  episodes.sort((a, b) => (a.no !== b.no ? a.no - b.no : a.order - b.order));

  const segments: KakuyomuSegment[] = [];
  for (const episode of episodes) {
    const parsed = parseKakuyomuEpisode(episode.text);
    // 本文が空の話は作らない
    if (parsed.body.trim() === "") continue;
    const { visibility, publishAt } = kakuyomuVisibilityOf(parsed.published, parsed.publishedAt);
    segments.push({
      title: parsed.title === "" ? `第${episode.no}話` : parsed.title,
      body: parsed.body,
      visibility,
      publishAt,
      sourceStatus: parsed.published,
    });
  }

  return { about, segments };
}
