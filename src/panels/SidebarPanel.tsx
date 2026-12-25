import React, { useState } from "react";
import { ChevronDown, ChevronRight, Download, Folder } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { previewSanitizedFilename } from "../tools/rectangle/rectMath";

interface SidebarPanelProps {
  onPickOutputDir: () => void;
  onExportPng: () => void;
}

export const SidebarPanel: React.FC<SidebarPanelProps> = ({
  onPickOutputDir,
  onExportPng,
}) => {
  const image = useEditorStore((s) => s.image);
  const selection = useEditorStore((s) => s.selection);
  const outputDir = useEditorStore((s) => s.outputDir);
  const outputName = useEditorStore((s) => s.outputName);
  const isExporting = useEditorStore((s) => s.isExporting);
  const lastExport = useEditorStore((s) => s.lastExport);
  const error = useEditorStore((s) => s.error);

  const setOutputName = useEditorStore((s) => s.setOutputName);

  const [exportOpen, setExportOpen] = useState(true);
  const [resultOpen, setResultOpen] = useState(true);

  const sanitizedPreview = `${previewSanitizedFilename(
    outputName || image?.stem || "corte"
  )}.png`;

  const canExport = Boolean(image && selection && outputDir && !isExporting);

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
          <span>Exportar PNG</span>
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

            <div className="panel-field">
              <label htmlFor="output-name-input">Nome do arquivo</label>
              <input
                id="output-name-input"
                type="text"
                disabled={!image}
                value={outputName}
                placeholder="nome_do_corte"
                onChange={(e) => setOutputName(e.target.value)}
              />
              <span className="file-preview" title="Nome final tratado sem acentos ou caracteres inválidos">
                {sanitizedPreview}
              </span>
            </div>

            <button
              type="button"
              className="btn-export-primary"
              disabled={!canExport}
              onClick={onExportPng}
              title="Exportar recorte em PNG direto do original (Ctrl+E)"
            >
              <Download size={14} />
              <span>{isExporting ? "Exportando..." : "Exportar PNG"}</span>
            </button>

            {!outputDir && image && (
              <p className="panel-note">Escolha uma pasta de destino para habilitar a exportação.</p>
            )}

            {error && <div className="panel-alert is-error">{error}</div>}
          </div>
        )}
      </section>

      {lastExport && (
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
                <div className="export-file-name" title={lastExport.outputPath}>
                  {lastExport.fileName}
                </div>
                <div className="export-meta">
                  {lastExport.width} × {lastExport.height} px, PNG sem perda
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </aside>
  );
};
