import { describe, expect, it, vi } from "vitest";

vi.mock("./storage", () => ({
  deleteImage: vi.fn(async (key: string) => {
    if (key.includes("fail")) throw new Error("KV quota exceeded");
  }),
}));

import { deleteImagesBestEffort } from "./cleanup";

describe("deleteImagesBestEffort", () => {
  it("一部が失敗しても例外にせず、失敗したキーを返す", async () => {
    const failed = await deleteImagesBestEffort(["ok-1", "fail-1", "ok-2"]);
    expect(failed).toEqual(["fail-1"]);
  });

  it("空配列では何もしない", async () => {
    expect(await deleteImagesBestEffort([])).toEqual([]);
  });
});
