import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SCHEMA_STATEMENTS } from "./index";

const normalize = (value: string) => value.replace(/\s+/g, " ").trim();

describe("schema.sql", () => {
  it("SCHEMA_STATEMENTS と一致する(本番 D1 の適用漏れ防止)", () => {
    const file = readFileSync(join(process.cwd(), "schema.sql"), "utf8");
    const statements = file
      .split(";")
      .map(normalize)
      .filter((s) => s.length > 0);

    expect(statements).toEqual(SCHEMA_STATEMENTS.map(normalize));
  });
});
