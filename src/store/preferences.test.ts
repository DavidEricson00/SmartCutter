import { beforeEach, describe, expect, it } from "vitest";
import { en } from "../i18n/en";
import { ptBR } from "../i18n/pt-BR";
import { translate } from "../i18n";
import {
  clampJpegQuality,
  clampUiScale,
  DEFAULT_PREFERENCES,
  MAX_UI_SCALE,
  MIN_UI_SCALE,
  renderNamePreview,
  resolveEffectiveOutputDir,
  resolveLanguage,
  resolveTheme,
  sanitizePreferences,
  validateNamePattern,
} from "./preferences";
import { ImageInfo, isAnyModalOpen, useEditorStore } from "./useEditorStore";

const IMG: ImageInfo = {
  path: "/tmp/pasta/hero.png",
  fileName: "hero.png",
  stem: "hero",
  width: 200,
  height: 200,
  format: "PNG",
};

describe("Preferences, system theme/language resolution, and i18n completeness", () => {
  beforeEach(() => {
    const s = useEditorStore.getState();
    s.clearImage();
    s.resetPreferences();
  });

  it("uses System for theme and language by default and clamps UI scale / JPEG quality", () => {
    expect(DEFAULT_PREFERENCES.theme).toBe("system");
    expect(DEFAULT_PREFERENCES.language).toBe("system");
    expect(DEFAULT_PREFERENCES.uiScale).toBe(100);
    expect(DEFAULT_PREFERENCES.outputFormat).toBe("png");
    expect(DEFAULT_PREFERENCES.confirmOnClose).toBe(true);

    expect(clampUiScale(20)).toBe(MIN_UI_SCALE);
    expect(clampUiScale(300)).toBe(MAX_UI_SCALE);
    expect(clampJpegQuality(0)).toBe(10);
    expect(clampJpegQuality(150)).toBe(100);
  });

  it("resolves system language (pt -> pt-BR, unsupported -> en) and system theme", () => {
    expect(resolveLanguage("system", ["pt-BR"])).toBe("pt-BR");
    expect(resolveLanguage("system", ["pt-PT"])).toBe("pt-BR");
    expect(resolveLanguage("system", ["pt"])).toBe("pt-BR");
    expect(resolveLanguage("system", ["en-US"])).toBe("en");
    expect(resolveLanguage("system", ["fr-FR"])).toBe("en");
    expect(resolveLanguage("system", ["ja-JP"])).toBe("en");
    expect(resolveLanguage("system", [])).toBe("en");
    expect(resolveLanguage("pt-BR", ["en-US"])).toBe("pt-BR");
    expect(resolveLanguage("en", ["pt-BR"])).toBe("en");

    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("resolves output folder for last, same-as-image (Unix & Windows), and fixed modes", () => {
    expect(
      resolveEffectiveOutputDir(
        { outputDirMode: "last", fixedOutputDir: "/fixed" },
        "/last",
        "/imgs/a.png"
      )
    ).toBe("/last");

    expect(
      resolveEffectiveOutputDir(
        { outputDirMode: "same-as-image", fixedOutputDir: "/fixed" },
        "/last",
        "/imgs/sprites/a.png"
      )
    ).toBe("/imgs/sprites");

    expect(
      resolveEffectiveOutputDir(
        { outputDirMode: "same-as-image", fixedOutputDir: "" },
        "/last",
        "C:\\Users\\Dev\\art\\a.png"
      )
    ).toBe("C:\\Users\\Dev\\art");

    expect(
      resolveEffectiveOutputDir(
        { outputDirMode: "fixed", fixedOutputDir: "/out/fixed" },
        "/last",
        "/imgs/a.png"
      )
    ).toBe("/out/fixed");
  });

  it("renders output filename templates with English tokens, free text, auto index, and validates errors", () => {
    expect(
      renderNamePreview("icon-{name}_{width}x{height}", "Herói", {
        width: 32,
        height: 64,
      })
    ).toBe("icon-Heroi_32x64");
    expect(
      renderNamePreview("{name}_{row}_{col}", "sheet", {
        index: 3,
        row: 2,
        col: 4,
      })
    ).toBe("sheet_02_04");
    // Multiple files always get an index even if pattern has no {index}
    expect(renderNamePreview("{name}", "sprite", { index: 2 })).toBe("sprite_002");

    // Validation catches unknown tokens, unbalanced braces and invalid filename chars
    expect(validateNamePattern("{name}_{width}x{height}")).toEqual({
      unknownTokens: [],
      hasUnbalancedBraces: false,
      hasInvalidChars: false,
    });
    expect(validateNamePattern("{nome}_{foo}")).toMatchObject({
      unknownTokens: ["{nome}", "{foo}"],
      hasUnbalancedBraces: false,
      hasInvalidChars: false,
    });
    expect(validateNamePattern("{name}/{index}?")).toMatchObject({
      unknownTokens: [],
      hasUnbalancedBraces: false,
      hasInvalidChars: true,
    });
    expect(validateNamePattern("{name_{index}")).toMatchObject({
      hasUnbalancedBraces: true,
    });
  });

  it("applies confirmOnClose, openZoomMode, resetPreferences and modal shortcut lock", () => {
    useEditorStore.getState().setPreferences({
      confirmOnClose: false,
      openZoomMode: "100",
      uiScale: 120,
      theme: "light",
    });

    useEditorStore.getState().setImage(IMG);
    expect(useEditorStore.getState().zoom).toBe(1);

    useEditorStore.getState().setSelection({ x: 0, y: 0, width: 50, height: 50 }, true);
    // With confirmOnClose=false, closing image succeeds immediately without queue
    expect(useEditorStore.getState().requestCloseImage(0)).toBe(true);
    expect(useEditorStore.getState().closeQueue).toBeNull();

    useEditorStore.getState().setPreferencesModalOpen(true);
    expect(isAnyModalOpen(useEditorStore.getState())).toBe(true);
    useEditorStore.getState().setPreferencesModalOpen(false);

    useEditorStore.getState().setShortcutsModalOpen(true);
    expect(isAnyModalOpen(useEditorStore.getState())).toBe(true);
    useEditorStore.getState().setShortcutsModalOpen(false);

    useEditorStore.getState().resetPreferences();
    expect(useEditorStore.getState().preferences).toEqual(DEFAULT_PREFERENCES);
  });

  it("sanitizes corrupted stored preferences safely", () => {
    const clean = sanitizePreferences({
      theme: "neon",
      language: "de",
      uiScale: 999,
      jpegQuality: -5,
    });
    expect(clean.theme).toBe("system");
    expect(clean.language).toBe("system");
    expect(clean.uiScale).toBe(MAX_UI_SCALE);
    expect(clean.jpegQuality).toBe(10);
  });

  it("keeps pt-BR and en translation dictionaries 100% aligned with non-empty values", () => {
    const ptKeys = Object.keys(ptBR).sort();
    const enKeys = Object.keys(en).sort();
    expect(enKeys).toEqual(ptKeys);

    for (const key of ptKeys) {
      expect(ptBR[key as keyof typeof ptBR].trim().length).toBeGreaterThan(0);
      expect(en[key as keyof typeof en].trim().length).toBeGreaterThan(0);
    }

    expect(translate("pt-BR", "prefs.title")).toBe("Preferências");
    expect(translate("en", "prefs.title")).toBe("Preferences");
  });
});
