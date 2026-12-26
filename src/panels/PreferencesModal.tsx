import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Folder, RotateCcw, X } from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { Select } from "../components/Select";
import { TranslationKey, useT } from "../i18n";
import {
  getFormatExtension,
  LanguagePreference,
  MAX_JPEG_QUALITY,
  MAX_UI_SCALE,
  MIN_JPEG_QUALITY,
  MIN_UI_SCALE,
  NameToken,
  OpenZoomMode,
  OutputDirMode,
  OutputFormat,
  renderNamePreview,
  SizeMismatchPolicy,
  ThemePreference,
  TransparencyBg,
  validateNamePattern,
} from "../store/preferences";
import { useEditorStore } from "../store/useEditorStore";

type PrefsTab = "general" | "appearance" | "export";

export const PreferencesModal: React.FC = () => {
  const t = useT();
  const isOpen = useEditorStore((s) => s.preferencesModalOpen);
  const prefs = useEditorStore((s) => s.preferences);
  const setPreferences = useEditorStore((s) => s.setPreferences);
  const resetPreferences = useEditorStore((s) => s.resetPreferences);
  const setPreferencesModalOpen = useEditorStore((s) => s.setPreferencesModalOpen);

  const [tab, setTab] = useState<PrefsTab>("general");
  const patternInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setPreferencesModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, setPreferencesModalOpen]);

  if (!isOpen) return null;

  const pickFixedFolder = async () => {
    try {
      const selected = await open({ directory: true, multiple: false });
      if (typeof selected === "string" && selected.length > 0) {
        setPreferences({ fixedOutputDir: selected });
      }
    } catch {
      // Ignore outside Tauri
    }
  };

  const ext = getFormatExtension(prefs.outputFormat);
  const singlePreview = `${renderNamePreview(prefs.namePattern, "sprite", {
    width: 64,
    height: 64,
  })}.${ext}`;
  const multiPreview1 = `${renderNamePreview(prefs.namePattern, "sprite", {
    index: 1,
    row: 1,
    col: 1,
    width: 64,
    height: 64,
  })}.${ext}`;
  const multiPreview2 = `${renderNamePreview(prefs.namePattern, "sprite", {
    index: 2,
    row: 1,
    col: 2,
    width: 64,
    height: 64,
  })}.${ext}`;
  const validation = validateNamePattern(prefs.namePattern);

  const insertToken = (token: NameToken) => {
    const tag = `{${token}}`;
    const input = patternInputRef.current;
    const current = prefs.namePattern;
    if (input && typeof input.selectionStart === "number") {
      const start = input.selectionStart;
      const end = input.selectionEnd ?? start;
      const next = current.slice(0, start) + tag + current.slice(end);
      setPreferences({ namePattern: next });
      requestAnimationFrame(() => {
        input.focus();
        const pos = start + tag.length;
        input.setSelectionRange(pos, pos);
      });
    } else {
      setPreferences({ namePattern: current + tag });
    }
  };

  const tokenDefs: Array<{ token: NameToken; descKey: TranslationKey }> = [
    { token: "name", descKey: "prefs.token.name" },
    { token: "index", descKey: "prefs.token.index" },
    { token: "row", descKey: "prefs.token.row" },
    { token: "col", descKey: "prefs.token.col" },
    { token: "width", descKey: "prefs.token.width" },
    { token: "height", descKey: "prefs.token.height" },
  ];

  return (
    <div
      className="modal-backdrop"
      onMouseDown={() => setPreferencesModalOpen(false)}
    >
      <div
        className="modal-dialog prefs-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="prefs-modal-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="prefs-modal-title">{t("prefs.title")}</h2>
          <button
            type="button"
            className="modal-close"
            onClick={() => setPreferencesModalOpen(false)}
            aria-label={t("common.close")}
          >
            <X size={15} />
          </button>
        </div>

        <div className="prefs-body">
          <nav className="prefs-sidebar" aria-label={t("prefs.title")}>
            <button
              type="button"
              className={`prefs-tab${tab === "general" ? " is-active" : ""}`}
              onClick={() => setTab("general")}
            >
              {t("prefs.tab.general")}
            </button>
            <button
              type="button"
              className={`prefs-tab${tab === "appearance" ? " is-active" : ""}`}
              onClick={() => setTab("appearance")}
            >
              {t("prefs.tab.appearance")}
            </button>
            <button
              type="button"
              className={`prefs-tab${tab === "export" ? " is-active" : ""}`}
              onClick={() => setTab("export")}
            >
              {t("prefs.tab.export")}
            </button>
          </nav>

          <div className="prefs-content">
            {tab === "general" && (
              <>
                <div className="pref-group">
                  <label htmlFor="pref-language">{t("prefs.language")}</label>
                  <Select<LanguagePreference>
                    id="pref-language"
                    value={prefs.language}
                    options={[
                      { value: "system", label: t("prefs.language.system") },
                      { value: "pt-BR", label: t("prefs.language.ptBR") },
                      { value: "en", label: t("prefs.language.en") },
                    ]}
                    onChange={(language) => setPreferences({ language })}
                  />
                  <span className="pref-hint">{t("prefs.languageHint")}</span>
                </div>

                <div className="pref-group">
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={prefs.confirmOnClose}
                      onChange={(e) =>
                        setPreferences({ confirmOnClose: e.target.checked })
                      }
                    />
                    <span>{t("prefs.confirmOnClose")}</span>
                  </label>
                </div>

                <div className="pref-group">
                  <label htmlFor="pref-mismatch">
                    {t("prefs.sizeMismatchPolicy")}
                  </label>
                  <Select<SizeMismatchPolicy>
                    id="pref-mismatch"
                    value={prefs.sizeMismatchPolicy}
                    options={[
                      { value: "ask", label: t("prefs.sizeMismatch.ask") },
                      { value: "keep", label: t("prefs.sizeMismatch.keep") },
                      { value: "scale", label: t("prefs.sizeMismatch.scale") },
                    ]}
                    onChange={(sizeMismatchPolicy) =>
                      setPreferences({ sizeMismatchPolicy })
                    }
                  />
                </div>

                <div className="pref-group">
                  <label htmlFor="pref-open-zoom">{t("prefs.openZoomMode")}</label>
                  <Select<OpenZoomMode>
                    id="pref-open-zoom"
                    value={prefs.openZoomMode}
                    options={[
                      { value: "fit", label: t("prefs.openZoom.fit") },
                      { value: "100", label: t("prefs.openZoom.100") },
                    ]}
                    onChange={(openZoomMode) => setPreferences({ openZoomMode })}
                  />
                </div>
              </>
            )}

            {tab === "appearance" && (
              <>
                <div className="pref-group">
                  <label htmlFor="pref-theme">{t("prefs.theme")}</label>
                  <Select<ThemePreference>
                    id="pref-theme"
                    value={prefs.theme}
                    options={[
                      { value: "system", label: t("prefs.theme.system") },
                      { value: "dark", label: t("prefs.theme.dark") },
                      { value: "light", label: t("prefs.theme.light") },
                    ]}
                    onChange={(theme) => setPreferences({ theme })}
                  />
                </div>

                <div className="pref-group">
                  <span>{t("prefs.transparencyBg")}</span>
                  <div className="bg-swatch-grid">
                    {(
                      [
                        ["checker-dark", t("prefs.bg.checkerDark")],
                        ["checker-light", t("prefs.bg.checkerLight")],
                        ["black", t("prefs.bg.black")],
                        ["white", t("prefs.bg.white")],
                      ] as Array<[TransparencyBg, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className={`bg-swatch-btn${
                          prefs.transparencyBg === id ? " is-active" : ""
                        }`}
                        onClick={() => setPreferences({ transparencyBg: id })}
                      >
                        <span className={`bg-swatch-preview is-${id}`} />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pref-group">
                  <div className="pref-label-row">
                    <label htmlFor="pref-ui-scale">{t("prefs.uiScale")}</label>
                    <span className="pref-value-badge">{prefs.uiScale}%</span>
                  </div>
                  <input
                    id="pref-ui-scale"
                    type="range"
                    className="ui-range"
                    min={MIN_UI_SCALE}
                    max={MAX_UI_SCALE}
                    step={5}
                    value={prefs.uiScale}
                    onChange={(e) =>
                      setPreferences({ uiScale: Number(e.target.value) })
                    }
                  />
                </div>
              </>
            )}

            {tab === "export" && (
              <>
                <div className="pref-group">
                  <label htmlFor="pref-outdir-mode">
                    {t("prefs.outputDirMode")}
                  </label>
                  <Select<OutputDirMode>
                    id="pref-outdir-mode"
                    value={prefs.outputDirMode}
                    options={[
                      { value: "last", label: t("prefs.outputDir.last") },
                      { value: "same-as-image", label: t("prefs.outputDir.same") },
                      { value: "fixed", label: t("prefs.outputDir.fixed") },
                    ]}
                    onChange={(outputDirMode) => setPreferences({ outputDirMode })}
                  />
                </div>

                {prefs.outputDirMode === "fixed" && (
                  <div className="pref-group">
                    <label htmlFor="pref-fixed-dir">
                      {t("prefs.fixedOutputDir")}
                    </label>
                    <div className="folder-row">
                      <input
                        id="pref-fixed-dir"
                        type="text"
                        className="pref-text-input"
                        readOnly
                        value={prefs.fixedOutputDir}
                        placeholder={t("export.outputDirPlaceholder")}
                        title={prefs.fixedOutputDir}
                      />
                      <button
                        type="button"
                        className="btn-icon-square"
                        onClick={() => void pickFixedFolder()}
                        title={t("export.pickDir")}
                      >
                        <Folder size={14} />
                      </button>
                    </div>
                  </div>
                )}

                <div className="pref-group">
                  <label htmlFor="pref-format">{t("prefs.outputFormat")}</label>
                  <Select<OutputFormat>
                    id="pref-format"
                    value={prefs.outputFormat}
                    options={[
                      { value: "png", label: t("export.formatPng") },
                      { value: "webp", label: t("export.formatWebp") },
                      { value: "jpeg", label: t("export.formatJpeg") },
                    ]}
                    onChange={(outputFormat) => setPreferences({ outputFormat })}
                  />
                </div>

                {prefs.outputFormat === "jpeg" && (
                  <div className="pref-group">
                    <div className="pref-label-row">
                      <label htmlFor="pref-jpeg-quality">
                        {t("prefs.jpegQuality")}
                      </label>
                      <span className="pref-value-badge">
                        {prefs.jpegQuality}%
                      </span>
                    </div>
                    <input
                      id="pref-jpeg-quality"
                      type="range"
                      className="ui-range"
                      min={MIN_JPEG_QUALITY}
                      max={MAX_JPEG_QUALITY}
                      step={5}
                      value={prefs.jpegQuality}
                      onChange={(e) =>
                        setPreferences({ jpegQuality: Number(e.target.value) })
                      }
                    />
                    <div className="panel-alert is-warning">
                      <AlertTriangle size={13} />
                      <span>{t("export.jpegWarning")}</span>
                    </div>
                  </div>
                )}

                <div className="pref-group">
                  <label htmlFor="pref-name-pattern">
                    {t("prefs.namePattern")}
                  </label>
                  <input
                    ref={patternInputRef}
                    id="pref-name-pattern"
                    type="text"
                    className="pref-text-input"
                    value={prefs.namePattern}
                    onChange={(e) =>
                      setPreferences({ namePattern: e.target.value })
                    }
                  />
                  <div className="token-chips">
                    {tokenDefs.map(({ token, descKey }) => (
                      <button
                        key={token}
                        type="button"
                        className="token-chip"
                        title={t(descKey)}
                        onClick={() => insertToken(token)}
                      >
                        {`{${token}}`}
                      </button>
                    ))}
                  </div>
                  <span className="pref-hint">{t("prefs.namePatternHint")}</span>
                  <div className="pattern-preview-box">
                    <div className="pattern-preview-row">
                      <span className="pattern-preview-label">
                        {t("prefs.previewSingle")}
                      </span>
                      <span className="pattern-preview-value">{singlePreview}</span>
                    </div>
                    <div className="pattern-preview-row">
                      <span className="pattern-preview-label">
                        {t("prefs.previewMulti")}
                      </span>
                      <span className="pattern-preview-value">
                        {multiPreview1}, {multiPreview2}
                      </span>
                    </div>
                  </div>
                  {validation.unknownTokens.length > 0 && (
                    <div className="panel-alert is-warning">
                      <AlertTriangle size={13} />
                      <span>
                        {t("prefs.patternWarnUnknown", {
                          tokens: validation.unknownTokens.join(", "),
                        })}
                      </span>
                    </div>
                  )}
                  {validation.hasUnbalancedBraces && (
                    <div className="panel-alert is-warning">
                      <AlertTriangle size={13} />
                      <span>{t("prefs.patternWarnBraces")}</span>
                    </div>
                  )}
                  {validation.hasInvalidChars && (
                    <div className="panel-alert is-warning">
                      <AlertTriangle size={13} />
                      <span>{t("prefs.patternWarnChars")}</span>
                    </div>
                  )}
                </div>

                <div className="pref-group">
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={prefs.openFolderAfterExport}
                      onChange={(e) =>
                        setPreferences({
                          openFolderAfterExport: e.target.checked,
                        })
                      }
                    />
                    <span>{t("prefs.openFolderAfterExport")}</span>
                  </label>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn-secondary-compact"
            onClick={resetPreferences}
          >
            <RotateCcw size={13} />
            <span>{t("prefs.reset")}</span>
          </button>
          <button
            type="button"
            className="btn-export-primary"
            onClick={() => setPreferencesModalOpen(false)}
          >
            <span>{t("common.close")}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
