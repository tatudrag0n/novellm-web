import { describe, expect, it } from "vitest";
import {
  READER_FONT_SIZE_PX,
  parseReaderPrefs,
  serializeReaderPrefs,
} from "./reader-prefs";

describe("reader prefs", () => {
  it("保存した向きと文字サイズを復元できる", () => {
    const raw = serializeReaderPrefs({ direction: "vertical", fontSize: "l" });
    expect(parseReaderPrefs(raw)).toEqual({ direction: "vertical", fontSize: "l" });
  });

  it("未保存・壊れた値は null（作者レイアウトの向きを既定にする）", () => {
    expect(parseReaderPrefs(null)).toBeNull();
    expect(parseReaderPrefs("")).toBeNull();
    expect(parseReaderPrefs("{broken")).toBeNull();
    expect(parseReaderPrefs(JSON.stringify({ direction: "diagonal", fontSize: "m" }))).toBeNull();
    expect(parseReaderPrefs(JSON.stringify({ direction: "vertical", fontSize: "xl" }))).toBeNull();
  });

  it("文字サイズは小16・中18・大20px", () => {
    expect(READER_FONT_SIZE_PX).toEqual({ s: 16, m: 18, l: 20 });
  });
});
