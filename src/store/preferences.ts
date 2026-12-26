export type ThemePreference = "system" | "dark" | "light";
export type ResolvedTheme = "dark" | "light";

export type LanguagePreference = "system" | "pt-BR" | "en";
export type ResolvedLanguage = "pt-BR" | "en";

export type TransparencyBg =
  | "checker-dark"
  | "checker-light"
  | "black"
  | "white";

export type OutputDirMode = "last" | "same-as-image" | "fixed";
export type OutputFormat = "png" | "webp" | "jpeg";
export type SizeMismatchPolicy = "ask" | "keep" | "scale";
export type OpenZoomMode = "fit" | "100";

export const MIN_UI_SCALE = 85;
export const MAX_UI_SCALE = 135;
export const DEFAULT_UI_SCALE = 100;

export const MIN_JPEG_QUALITY = 10;
export const MAX_JPEG_QUALITY = 100;
export const DEFAULT_JPEG_QUALITY = 90;

export interface AppPreferences {
  theme: ThemePreference;
  language: LanguagePreference;
  transparencyBg: TransparencyBg;
  uiScale: number;
  confirmOnClose: boolean;
  sizeMismatchPolicy: SizeMismatchPolicy;
  openZoomMode: OpenZoomMode;
  outputDirMode: OutputDirMode;
  fixedOutputDir: string;
  outputFormat: OutputFormat;
  jpegQuality: number;
  namePattern: string;
  openFolderAfterExport: boolean;
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: "system",
  language: "system",
  transparencyBg: "checker-dark",
  uiScale: DEFAULT_UI_SCALE,
  confirmOnClose: true,
  sizeMismatchPolicy: "ask",
  openZoomMode: "fit",
  outputDirMode: "last",
  fixedOutputDir: "",
  outputFormat: "png",
  jpegQuality: DEFAULT_JPEG_QUALITY,
  namePattern: "{name}",
  openFolderAfterExport: false,
};

export const VALID_NAME_TOKENS = [
  "name",
  "index",
  "row",
  "col",
  "width",
  "height",
] as const;

export type NameToken = (typeof VALID_NAME_TOKENS)[number];

export interface NamePatternValidation {
  unknownTokens: string[];
  hasUnbalancedBraces: boolean;
  hasInvalidChars: boolean;
}

export function validateNamePattern(pattern: string): NamePatternValidation {
  const unknownTokens: string[] = [];
  const validSet = new Set<string>(VALID_NAME_TOKENS);
  let hasUnbalancedBraces = false;

  // Check balanced braces and extract tokens
  let depth = 0;
  let tokenStart = -1;
  let withoutTokens = "";

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "{") {
      if (depth > 0) hasUnbalancedBraces = true;
      depth += 1;
      tokenStart = i + 1;
    } else if (ch === "}") {
      if (depth === 0) {
        hasUnbalancedBraces = true;
      } else {
        const token = pattern.slice(tokenStart, i);
        if (!validSet.has(token) && !unknownTokens.includes(`{${token}}`)) {
          unknownTokens.push(`{${token}}`);
        }
        depth -= 1;
        tokenStart = -1;
      }
    } else if (depth === 0) {
      withoutTokens += ch;
    }
  }
  if (depth !== 0) {
    hasUnbalancedBraces = true;
  }

  // Free text outside tokens: allow letters (including accents), digits, spaces, _ and -
  const stripped = withoutTokens.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const hasInvalidChars = /[^A-Za-z0-9_\-\s]/.test(stripped);

  return {
    unknownTokens,
    hasUnbalancedBraces,
    hasInvalidChars,
  };
}

const STORAGE_PREFS_KEY = "smart-cutter.preferences";

export function clampUiScale(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_UI_SCALE;
  return Math.max(MIN_UI_SCALE, Math.min(MAX_UI_SCALE, Math.round(value)));
}

export function clampJpegQuality(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_JPEG_QUALITY;
  return Math.max(
    MIN_JPEG_QUALITY,
    Math.min(MAX_JPEG_QUALITY, Math.round(value))
  );
}

/**
 * Resolves system language: Portuguese locales -> "pt-BR", any unsupported locale -> "en".
 */
export function resolveLanguage(
  pref: LanguagePreference,
  systemLocales?: readonly string[]
): ResolvedLanguage {
  if (pref === "pt-BR" || pref === "en") return pref;
  const candidates: string[] = [];
  if (systemLocales !== undefined) {
    candidates.push(...systemLocales);
  } else if (typeof navigator !== "undefined") {
    if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
      candidates.push(...navigator.languages);
    } else if (navigator.language) {
      candidates.push(navigator.language);
    }
  }
  for (const loc of candidates) {
    const norm = loc.trim().toLowerCase();
    if (!norm) continue;
    if (norm === "pt" || norm.startsWith("pt-") || norm.startsWith("pt_")) {
      return "pt-BR";
    }
    // First explicit non-Portuguese locale falls back to English
    return "en";
  }
  return "en";
}

export function resolveTheme(
  pref: ThemePreference,
  systemPrefersDark?: boolean
): ResolvedTheme {
  if (pref === "dark" || pref === "light") return pref;
  if (systemPrefersDark !== undefined) {
    return systemPrefersDark ? "dark" : "light";
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  return "dark";
}

export function getFormatExtension(format: OutputFormat): string {
  switch (format) {
    case "webp":
      return "webp";
    case "jpeg":
      return "jpg";
    default:
      return "png";
  }
}

export function resolveEffectiveOutputDir(
  prefs: Pick<AppPreferences, "outputDirMode" | "fixedOutputDir">,
  lastOutputDir: string,
  imagePath?: string | null
): string {
  if (prefs.outputDirMode === "fixed") {
    return prefs.fixedOutputDir.trim();
  }
  if (prefs.outputDirMode === "same-as-image" && imagePath) {
    const idx = Math.max(imagePath.lastIndexOf("/"), imagePath.lastIndexOf("\\"));
    if (idx > 0) return imagePath.slice(0, idx);
    if (idx === 0) return "/";
  }
  return lastOutputDir;
}

export function renderNamePreview(
  pattern: string,
  baseName: string,
  opts?: {
    index?: number;
    row?: number;
    col?: number;
    width?: number;
    height?: number;
  }
): string {
  const cleanBase =
    baseName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, "_")
      .replace(/[^A-Za-z0-9_-]/g, "")
      .replace(/_+/g, "_")
      .replace(/^[_-]+|[_-]+$/g, "") || "corte";

  const trimmed = pattern.trim();
  const idx = opts?.index;
  if (!trimmed) {
    return idx !== undefined
      ? `${cleanBase}_${String(idx).padStart(3, "0")}`
      : cleanBase;
  }

  const hasIdx =
    trimmed.includes("{index}") ||
    trimmed.includes("{row}") ||
    trimmed.includes("{col}");

  const replacements: Array<[string, string]> = [
    ["{name}", cleanBase],
    ["{index}", String(idx ?? 1).padStart(3, "0")],
    ["{row}", String(opts?.row ?? 1).padStart(2, "0")],
    ["{col}", String(opts?.col ?? 1).padStart(2, "0")],
    ["{width}", String(opts?.width ?? 100)],
    ["{height}", String(opts?.height ?? 100)],
  ];
  let out = trimmed;
  for (const [token, val] of replacements) {
    out = out.split(token).join(val);
  }

  if (idx !== undefined && !hasIdx) {
    out += `_${String(idx).padStart(3, "0")}`;
  }

  return (
    out
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, "_")
      .replace(/[^A-Za-z0-9_-]/g, "")
      .replace(/_+/g, "_")
      .replace(/^[_-]+|[_-]+$/g, "") || "corte"
  );
}

export function sanitizePreferences(raw: unknown): AppPreferences {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PREFERENCES };
  const obj = raw as Record<string, unknown>;
  const theme: ThemePreference =
    obj.theme === "dark" || obj.theme === "light" || obj.theme === "system"
      ? obj.theme
      : DEFAULT_PREFERENCES.theme;
  const language: LanguagePreference =
    obj.language === "pt-BR" || obj.language === "en" || obj.language === "system"
      ? obj.language
      : DEFAULT_PREFERENCES.language;
  const transparencyBg: TransparencyBg =
    obj.transparencyBg === "checker-dark" ||
    obj.transparencyBg === "checker-light" ||
    obj.transparencyBg === "black" ||
    obj.transparencyBg === "white"
      ? obj.transparencyBg
      : DEFAULT_PREFERENCES.transparencyBg;
  const sizeMismatchPolicy: SizeMismatchPolicy =
    obj.sizeMismatchPolicy === "ask" ||
    obj.sizeMismatchPolicy === "keep" ||
    obj.sizeMismatchPolicy === "scale"
      ? obj.sizeMismatchPolicy
      : DEFAULT_PREFERENCES.sizeMismatchPolicy;
  const openZoomMode: OpenZoomMode =
    obj.openZoomMode === "fit" || obj.openZoomMode === "100"
      ? obj.openZoomMode
      : DEFAULT_PREFERENCES.openZoomMode;
  const outputDirMode: OutputDirMode =
    obj.outputDirMode === "last" ||
    obj.outputDirMode === "same-as-image" ||
    obj.outputDirMode === "fixed"
      ? obj.outputDirMode
      : DEFAULT_PREFERENCES.outputDirMode;
  const outputFormat: OutputFormat =
    obj.outputFormat === "png" ||
    obj.outputFormat === "webp" ||
    obj.outputFormat === "jpeg"
      ? obj.outputFormat
      : DEFAULT_PREFERENCES.outputFormat;

  return {
    theme,
    language,
    transparencyBg,
    uiScale:
      typeof obj.uiScale === "number"
        ? clampUiScale(obj.uiScale)
        : DEFAULT_PREFERENCES.uiScale,
    confirmOnClose:
      typeof obj.confirmOnClose === "boolean"
        ? obj.confirmOnClose
        : DEFAULT_PREFERENCES.confirmOnClose,
    sizeMismatchPolicy,
    openZoomMode,
    outputDirMode,
    fixedOutputDir:
      typeof obj.fixedOutputDir === "string"
        ? obj.fixedOutputDir
        : DEFAULT_PREFERENCES.fixedOutputDir,
    outputFormat,
    jpegQuality:
      typeof obj.jpegQuality === "number"
        ? clampJpegQuality(obj.jpegQuality)
        : DEFAULT_PREFERENCES.jpegQuality,
    namePattern:
      typeof obj.namePattern === "string" && obj.namePattern.trim().length > 0
        ? obj.namePattern
        : DEFAULT_PREFERENCES.namePattern,
    openFolderAfterExport:
      typeof obj.openFolderAfterExport === "boolean"
        ? obj.openFolderAfterExport
        : DEFAULT_PREFERENCES.openFolderAfterExport,
  };
}

export function loadPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function persistPreferences(prefs: AppPreferences): void {
  try {
    localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore in non-browser environments
  }
}
