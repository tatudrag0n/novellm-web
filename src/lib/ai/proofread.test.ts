import { describe, expect, it } from "vitest";
import { extractJson } from "./client";
import { normalizeFindings } from "./proofread";

describe("extractJson", () => {
  it("素の JSON をパースする", () => {
    expect(extractJson('{"findings":[]}')).toEqual({ findings: [] });
  });

  it("コードフェンスを剥がす", () => {
    expect(extractJson('結果:\n```json\n{"findings":[]}\n```')).toEqual({ findings: [] });
  });

  it("前後の説明を無視して JSON を抽出する", () => {
    expect(extractJson('はい。{"a":1} 以上です。')).toEqual({ a: 1 });
  });
});

describe("normalizeFindings", () => {
  const source = "彼は走った。その時、空は赤かった。";

  it("本文に存在する引用だけを残す", () => {
    const raw = [
      { kind: "誤字", quote: "走った", reason: "表記", suggestion: "走た", uncertainty: 0.2 },
      { kind: "誤字", quote: "存在しない", reason: "無効" },
    ];
    const out = normalizeFindings(raw, source);
    expect(out).toHaveLength(1);
    expect(out[0].quote).toBe("走った");
    expect(out[0].suggestion).toBe("走た");
  });

  it("不正な kind は「その他」にし、不確実性を 0..1 に丸める", () => {
    const out = normalizeFindings(
      [{ kind: "謎", quote: "空は赤かった", reason: "確認", uncertainty: 9 }],
      source,
    );
    expect(out[0].kind).toBe("その他");
    expect(out[0].uncertainty).toBe(1);
  });

  it("同じ引用+理由の重複を除く", () => {
    const raw = [
      { kind: "文法", quote: "空は赤かった", reason: "同じ", uncertainty: 0.5 },
      { kind: "文法", quote: "空は赤かった", reason: "同じ", uncertainty: 0.5 },
    ];
    expect(normalizeFindings(raw, source)).toHaveLength(1);
  });
});
