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

  it("主要AIプロバイダーのテキストプリセットがある", () => {
    const byId = new Map(PROVIDER_PRESETS.map((preset) => [preset.id, preset]));
    for (const id of ["openai", "anthropic", "google-gemini", "mistral", "xai", "deepseek", "openrouter"]) {
      const preset = byId.get(id);
      expect(preset, id).toBeDefined();
      expect(preset?.kind).toBe("text");
      expect(preset?.baseUrl).toMatch(/^https:\/\//);
    }
    expect(byId.get("mistral")?.baseUrl).toBe("https://api.mistral.ai/openai/v1");
    expect(byId.get("google-gemini")?.baseUrl).toBe(
      "https://generativelanguage.googleapis.com/v1beta/openai",
    );
    expect(byId.get("xai")?.baseUrl).toBe("https://api.x.ai/v1");
    expect(byId.get("deepseek")?.baseUrl).toBe("https://api.deepseek.com/v1");
  });

  it("削除したプロバイダーのプリセットがない", () => {
    expect(PROVIDER_PRESETS.some((preset) => preset.id === "sarashina")).toBe(false);
    expect(
      PROVIDER_PRESETS.some((preset) => /sarashina/i.test(`${preset.label} ${preset.baseUrl}`)),
    ).toBe(false);
  });

  it("OpenRouter の画像プリセットがある", () => {
    expect(PROVIDER_PRESETS.some((preset) => preset.protocol === "openrouter_images")).toBe(
      true,
    );
  });
});
