import { describe, expect, it } from "vitest";
import { PROVIDER_PRESETS } from "../../../config/providers";

describe("provider presets", () => {
  it("画像プリセットは画像用プロトコルを使う", () => {
    const images = PROVIDER_PRESETS.filter((preset) => preset.kind === "image");
    expect(images.length).toBeGreaterThan(0);
    for (const preset of images) {
      expect(["openai_images", "openrouter_images"]).toContain(preset.protocol);
    }
  });

  it("OpenRouter の画像プリセットがある", () => {
    expect(PROVIDER_PRESETS.some((preset) => preset.protocol === "openrouter_images")).toBe(
      true,
    );
  });
});
