import React, { useEffect, useState } from "react";
import { AlertTriangle, Folder, RotateCcw, X } from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { useT } from "../i18n";
import {
  getFormatExtension,
  LanguagePreference,
  MAX_JPEG_QUALITY,
  MAX_UI_SCALE,
  MIN_JPEG_QUALITY,
  MIN_UI_SCALE,
  OpenZoomMode,
  OutputDirMode,
  OutputFormat,
  renderNamePreview,
  SizeMismatchPolicy,
  ThemePreference,
  TransparencyBg,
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

  const exampleName = `${renderNamePreview(prefs.namePattern, "sprite", {
    index: 1,
    row: 1,
    col: 2,
    width: 64,
    height: 64,
  })}.${getFormatExtension(prefs.outputFormat)}`;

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
                  <select
                    id="pref-language"
                    className="pref-select"
                    value={prefs.language}
                    onChange={(e) =>
                      setPreferences({
                        language: e.target.value as LanguagePreference,
                      })
                    }
                  >
                    <option value="system">{t("prefs.language.system")}</option>
                    <option value="pt-BR">{t("prefs.language.ptBR")}</option>
                    <option value="en">{t("prefs.language.en")}</option>
                  </select>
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
                  <select
                    id="pref-mismatch"
                    className="pref-select"
                    value={prefs.sizeMismatchPolicy}
                    onChange={(e) =>
                      setPreferences({
                        sizeMismatchPolicy: e.target.value as SizeMismatchPolicy,
                      })
                    }
                  >
                    <option value="ask">{t("prefs.sizeMismatch.ask")}</option>
                    <option value="keep">{t("prefs.sizeMismatch.keep")}</option>
                    <option value="scale">{t("prefs.sizeMismatch.scale")}</option>
                  </select>
                </div>

                <div className="pref-group">
                  <label htmlFor="pref-open-zoom">{t("prefs.openZoomMode")}</label>
                  <select
                    id="pref-open-zoom"
                    className="pref-select"
                    value={prefs.openZoomMode}
                    onChange={(e) =>
                      setPreferences({
                        openZoomMode: e.target.value as OpenZoomMode,
                      })
                    }
                  >
                    <option value="fit">{t("prefs.openZoom.fit")}</option>
                    <option value="100">{t("prefs.openZoom.100")}</option>
                  </select>
                </div>
              </>
            )}

            {tab === "appearance" && (
              <>
                <div className="pref-group">
                  <label htmlFor="pref-theme">{t("prefs.theme")}</label>
                  <select
                    id="pref-theme"
                    className="pref-select"
                    value={prefs.theme}
                    onChange={(e) =>
                      setPreferences({ theme: e.target.value as ThemePreference })
                    }
                  >
                    <option value="system">{t("prefs.theme.system")}</option>
                    <option value="dark">{t("prefs.theme.dark")}</option>
                    <option value="light">{t("prefs.theme.light")}</option>
                  </select>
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
                    min={MIN_UI_SCALE}
                    max={MAX_UI_SCALE}
                    step={5}
                    value={prefs.uiScale}
                    onChange={(e) =>
                      setPreferences({ uiScale: Number(e.target.value) })
                    }
                  />
                  <span className="pref-hint">{t("prefs.uiScaleHint")}</span>
                </div>
              </>
            )}

            {tab === "export" && (
              <>
                <div className="pref-group">
                  <label htmlFor="pref-outdir-mode">
                    {t("prefs.outputDirMode")}
                  </label>
                  <select
                    id="pref-outdir-mode"
                    className="pref-select"
                    value={prefs.outputDirMode}
                    onChange={(e) =>
                      setPreferences({
                        outputDirMode: e.target.value as OutputDirMode,
                      })
                    }
                  >
                    <option value="last">{t("prefs.outputDir.last")}</option>
                    <option value="same-as-image">
                      {t("prefs.outputDir.same")}
                    </option>
                    <option value="fixed">{t("prefs.outputDir.fixed")}</option>
                  </select>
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
                  <select
                    id="pref-format"
                    className="pref-select"
                    value={prefs.outputFormat}
                    onChange={(e) =>
                      setPreferences({
                        outputFormat: e.target.value as OutputFormat,
                      })
                    }
                  >
                    <option value="png">{t("export.formatPng")}</option>
                    <option value="webp">{t("export.formatWebp")}</option>
                    <option value="jpeg">{t("export.formatJpeg")}</option>
                  </select>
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
                    id="pref-name-pattern"
                    type="text"
                    className="pref-text-input"
                    value={prefs.namePattern}
                    onChange={(e) =>
                      setPreferences({ namePattern: e.target.value })
                    }
                  />
                  <span className="pref-hint">{t("prefs.namePatternHint")}</span>
                  <span className="pref-hint">
                    {t("prefs.namePatternExample", { example: exampleName })}
                  </span>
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
