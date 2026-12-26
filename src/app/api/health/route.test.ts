import { describe, expect, it, vi } from "vitest";

const run = vi.fn();

vi.mock("@/lib/db", () => ({
  getDb: async () => ({ run }),
}));

import { GET } from "./route";

describe("GET /api/health", () => {
  it("成功時は ok のみを返し、環境情報やDB詳細を含めない", async () => {
    run.mockResolvedValueOnce(undefined);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("失敗時も詳細を含めず 500 と ok:false のみを返す", async () => {
    run.mockRejectedValueOnce(new Error("db connection detail"));
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false });
  });
});
