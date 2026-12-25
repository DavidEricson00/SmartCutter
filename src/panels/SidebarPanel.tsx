import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Download, Folder, Layers } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { getOrientedSize, previewSanitizedFilename } from "../tools/rectangle/rectMath";
import { computeSpriteGridPreview } from "../tools/sprite/spriteMath";

interface SidebarPanelProps {
  onPickOutputDir: () => void;
  onExportCurrent: () => void;
  onPickCommonBoxFiles: () => void;
}

export const SidebarPanel: React.FC<SidebarPanelProps> = ({
  onPickOutputDir,
  onExportCurrent,
  onPickCommonBoxFiles,
}) => {
  const image = useEditorStore((s) => s.image);
  const activeTool = useEditorStore((s) => s.activeTool);
  const rotation = useEditorStore((s) => s.rotation);
  const selection = useEditorStore((s) => s.selection);
  const sprite = useEditorStore((s) => s.sprite);
  const trim = useEditorStore((s) => s.trim);
  const trimPreviewBounds = useEditorStore((s) => s.trimPreviewBounds);
  const outputDir = useEditorStore((s) => s.outputDir);
  const outputName = useEditorStore((s) => s.outputName);
  const isExporting = useEditorStore((s) => s.isExporting);
  const lastFeedback = useEditorStore((s) => s.lastFeedback);
  const error = useEditorStore((s) => s.error);

  const setOutputName = useEditorStore((s) => s.setOutputName);

  const [exportOpen, setExportOpen] = useState(true);
  const [resultOpen, setResultOpen] = useState(true);

  const orientedSize = image
    ? getOrientedSize(image.width, image.height, rotation)
    : null;

  const spritePreview = useMemo(() => {
    if (!orientedSize || activeTool !== "sprite") return null;
    return computeSpriteGridPreview(orientedSize.width, orientedSize.height, sprite);
  }, [activeTool, orientedSize, sprite]);

  const sanitizedBase = previewSanitizedFilename(
    outputName || image?.stem || "corte"
  );

  const isCommonBoxMode =
    activeTool === "trim" && trim.commonBoxFiles.length > 0;

  let sectionTitle = "Exportar PNG";
  let buttonLabel = "Exportar PNG";
  let previewText = `${sanitizedBase}.png`;
  let canExport = false;

  if (activeTool === "sprite") {
    sectionTitle = "Exportar Sprite Sheet";
    buttonLabel = `Exportar sprites (${spritePreview?.cells.length ?? 0})`;
    previewText = `${sanitizedBase}/${sanitizedBase}_001.png`;
    canExport = Boolean(
      image &&
        outputDir &&
        !isExporting &&
        spritePreview &&
        !spritePreview.error &&
        spritePreview.cells.length > 0
    );
  } else if (isCommonBoxMode) {
    sectionTitle = "Exportar Caixa Comum";
    buttonLabel = `Exportar lote (${trim.commonBoxFiles.length})`;
    previewText = `${trim.commonBoxFiles.length} arquivos PNG${
      trim.saveJson ? " + caixa_comum_posicoes.json" : ""
    }`;
    canExport = Boolean(outputDir && !isExporting);
  } else if (activeTool === "trim") {
    sectionTitle = "Exportar Menor Área";
    buttonLabel = "Exportar menor área";
    previewText = `${sanitizedBase}.png${
      trim.saveJson ? ` + ${sanitizedBase}_posicoes.json` : ""
    }`;
    canExport = Boolean(image && outputDir && !isExporting && trimPreviewBounds);
  } else {
    canExport = Boolean(image && selection && outputDir && !isExporting);
  }

  return (
    <aside className="right-panel" aria-label="Exportação">
      <section className="collapsible-section">
        <button
          type="button"
          className="section-toggle"
          onClick={() => setExportOpen((v) => !v)}
          aria-expanded={exportOpen}
        >
          {exportOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span>{sectionTitle}</span>
        </button>

        {exportOpen && (
          <div className="section-body">
            <div className="panel-field">
              <label htmlFor="output-dir-input">Pasta de destino</label>
              <div className="folder-row">
                <input
                  id="output-dir-input"
                  type="text"
                  readOnly
                  value={outputDir}
                  placeholder="Escolha uma pasta..."
                  title={outputDir || "Nenhuma pasta selecionada"}
                />
                <button
                  type="button"
                  className="btn-icon-square"
                  onClick={onPickOutputDir}
                  title="Escolher pasta de destino"
                >
                  <Folder size={14} />
                </button>
              </div>
            </div>

            {!isCommonBoxMode && (
              <div className="panel-field">
                <label htmlFor="output-name-input">
                  {activeTool === "sprite" ? "Subpasta e prefixo" : "Nome do arquivo"}
                </label>
                <input
                  id="output-name-input"
                  type="text"
                  disabled={!image}
                  value={outputName}
                  placeholder="nome_do_corte"
                  onChange={(e) => setOutputName(e.target.value)}
                />
                <span
                  className="file-preview"
                  title="Saída tratada sem acentos ou caracteres inválidos"
                >
                  {previewText}
                </span>
              </div>
            )}

            {isCommonBoxMode && (
              <div className="panel-field">
                <label>Imagens do lote ({trim.commonBoxFiles.length})</label>
                <div className="batch-list">
                  {trim.commonBoxFiles.map((filePath) => {
                    const name = filePath.split(/[/\\]/).pop() ?? filePath;
                    return (
                      <div key={filePath} className="batch-item" title={filePath}>
                        {name}
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="btn-secondary-compact"
                  onClick={onPickCommonBoxFiles}
                >
                  <Layers size={13} />
                  <span>Trocar imagens</span>
                </button>
                <span className="file-preview">{previewText}</span>
              </div>
            )}

            <button
              type="button"
              className="btn-export-primary"
              disabled={!canExport}
              onClick={onExportCurrent}
              title="Executar exportação pelo Rust (Ctrl+E)"
            >
              <Download size={14} />
              <span>{isExporting ? "Exportando..." : buttonLabel}</span>
            </button>

            {!outputDir && (image || isCommonBoxMode) && (
              <p className="panel-note">
                Escolha uma pasta de destino para habilitar a exportação.
              </p>
            )}

            {error && <div className="panel-alert is-error">{error}</div>}
          </div>
        )}
      </section>

      {lastFeedback && (
        <section className="collapsible-section">
          <button
            type="button"
            className="section-toggle"
            onClick={() => setResultOpen((v) => !v)}
            aria-expanded={resultOpen}
          >
            {resultOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            <span>Último corte</span>
          </button>

          {resultOpen && (
            <div className="section-body">
              <div className="panel-alert is-success">
                <div className="export-file-name" title={lastFeedback.path}>
                  {lastFeedback.title}
                </div>
                <div className="export-meta">{lastFeedback.detail}</div>
              </div>
            </div>
          )}
        </section>
      )}
    </aside>
  );
};
