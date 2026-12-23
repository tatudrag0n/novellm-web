import { describe, expect, it } from "vitest";
import { fixRejectedChatParams, samplingParams } from "./chat-params";

describe("samplingParams", () => {
  it("reasoning_effort があるときは temperature を送らない", () => {
    expect(samplingParams("low")).toEqual({ reasoning_effort: "low" });
  });

  it("reasoning_effort が無いときは temperature 既定値を送る", () => {
    expect(samplingParams()).toEqual({ temperature: 0.2 });
    expect(samplingParams(undefined)).toEqual({ temperature: 0.2 });
  });
});

describe("fixRejectedChatParams", () => {
  const body = {
    model: "deepseek-v4.1-flash-1017",
    messages: [{ role: "user", content: "hi" }],
    temperature: 0.2,
    reasoning_effort: "low",
    max_tokens: 4000,
    stream: false,
  };

  it("temperature 競合エラーでは temperature だけ外して reasoning_effort を残す", () => {
    const fixed = fixRejectedChatParams(
      body,
      "temperature is controlled by reasoning_effort for this model; omit it or use 1.0.",
    );
    expect(fixed).not.toBeNull();
    expect(fixed).not.toHaveProperty("temperature");
    expect(fixed?.reasoning_effort).toBe("low");
    expect(fixed?.max_tokens).toBe(4000);
  });

  it("reasoning_effort 非対応エラーでは reasoning_effort を外す", () => {
    const fixed = fixRejectedChatParams(body, "unknown parameter: reasoning_effort");
    expect(fixed).not.toHaveProperty("reasoning_effort");
    expect(fixed?.temperature).toBe(0.2);
  });

  it("max_tokens 言及では max_completion_tokens に入れ替える", () => {
    const fixed = fixRejectedChatParams(
      body,
      "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.",
    );
    expect(fixed).not.toHaveProperty("max_tokens");
    expect(fixed?.max_completion_tokens).toBe(4000);
  });

  it("max_completion_tokens 言及では max_tokens に戻す", () => {
    const fixed = fixRejectedChatParams(
      { model: "m", messages: [], max_completion_tokens: 100 },
      "unknown parameter max_completion_tokens",
    );
    expect(fixed?.max_tokens).toBe(100);
    expect(fixed).not.toHaveProperty("max_completion_tokens");
  });

  it("パラメータ起因でないエラーでは null（再試行しない）", () => {
    expect(fixRejectedChatParams(body, "invalid model: foo")).toBeNull();
    expect(fixRejectedChatParams(body, "context length exceeded")).toBeNull();
  });

  it("言及されたパラメータが body に無ければ null", () => {
    expect(
      fixRejectedChatParams({ model: "m", messages: [] }, "temperature is not supported"),
    ).toBeNull();
  });
});
