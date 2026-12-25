import React from "react";
import { Download, Folder, Maximize, X } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import {
  clampRectToBounds,
  getOrientedSize,
  previewSanitizedFilename,
} from "../tools/rectangle/rectMath";

interface SidebarPanelProps {
  onPickOutputDir: () => void;
  onExportPng: () => void;
}

export const SidebarPanel: React.FC<SidebarPanelProps> = ({
  onPickOutputDir,
  onExportPng,
}) => {
  const image = useEditorStore((s) => s.image);
  const rotation = useEditorStore((s) => s.rotation);
  const selection = useEditorStore((s) => s.selection);
  const outputDir = useEditorStore((s) => s.outputDir);
  const outputName = useEditorStore((s) => s.outputName);
  const centerModifierKey = useEditorStore((s) => s.centerModifierKey);
  const isExporting = useEditorStore((s) => s.isExporting);
  const lastExport = useEditorStore((s) => s.lastExport);
  const error = useEditorStore((s) => s.error);

  const setSelection = useEditorStore((s) => s.setSelection);
  const setOutputName = useEditorStore((s) => s.setOutputName);

  const orientedSize = image
    ? getOrientedSize(image.width, image.height, rotation)
    : null;

  const updateField = (field: "x" | "y" | "width" | "height", raw: string) => {
    if (!orientedSize) return;
    const val = Number.parseInt(raw, 10);
    if (Number.isNaN(val)) return;
    const base = selection ?? { x: 0, y: 0, width: 1, height: 1 };
    const next = { ...base, [field]: Math.max(field === "width" || field === "height" ? 1 : 0, val) };
    setSelection(clampRectToBounds(next, orientedSize));
  };

  const selectFullImage = () => {
    if (!orientedSize) return;
    setSelection({
      x: 0,
      y: 0,
      width: orientedSize.width,
      height: orientedSize.height,
    });
  };

  const sanitizedPreview = `${previewSanitizedFilename(
    outputName || image?.stem || "corte"
  )}.png`;

  const canExport = Boolean(image && selection && outputDir && !isExporting);
  const centerLabel = centerModifierKey === "ctrl" ? "Ctrl" : "Alt";

  return (
    <aside className="sidebar">
      <section className="panel-section">
        <div className="section-header">
          <h3>Seleção (Retângulo)</h3>
          <div className="section-actions">
            <button
              className="btn-link"
              onClick={selectFullImage}
              disabled={!image}
              title="Selecionar imagem inteira"
            >
              <Maximize size={13} /> Tudo
            </button>
            {selection && (
              <button
                className="btn-link"
                onClick={() => setSelection(null)}
                title="Limpar seleção (Esc)"
              >
                <X size={13} /> Limpar
              </button>
            )}
          </div>
        </div>

        <div className="grid-2">
          <label className="field">
            <span>X</span>
            <input
              type="number"
              min={0}
              disabled={!image}
              value={selection?.x ?? ""}
              placeholder="0"
              onChange={(e) => updateField("x", e.target.value)}
            />
          </label>
          <label className="field">
            <span>Y</span>
            <input
              type="number"
              min={0}
              disabled={!image}
              value={selection?.y ?? ""}
              placeholder="0"
              onChange={(e) => updateField("y", e.target.value)}
            />
          </label>
          <label className="field">
            <span>Largura</span>
            <input
              type="number"
              min={1}
              disabled={!image}
              value={selection?.width ?? ""}
              placeholder="0"
              onChange={(e) => updateField("width", e.target.value)}
            />
          </label>
          <label className="field">
            <span>Altura</span>
            <input
              type="number"
              min={1}
              disabled={!image}
              value={selection?.height ?? ""}
              placeholder="0"
              onChange={(e) => updateField("height", e.target.value)}
            />
          </label>
        </div>

        <ul className="hint-list">
          <li><code>Shift</code> + alça: mantém proporção</li>
          <li><code>{centerLabel}</code> + alça: redimensiona pelo centro</li>
          <li><code>Espaço</code> + arrastar: mover imagem (ou reposicionar ao desenhar)</li>
          <li><code>Setas</code> / <code>Shift+Setas</code>: mover 1 px / 10 px</li>
        </ul>
      </section>

      <section className="panel-section">
        <h3>Exportar PNG</h3>

        <div className="field">
          <span>Pasta de destino</span>
          <div className="folder-row">
            <input
              type="text"
              readOnly
              value={outputDir}
              placeholder="Escolha uma pasta..."
              title={outputDir}
            />
            <button
              className="btn btn-icon"
              onClick={onPickOutputDir}
              title="Escolher pasta de destino"
            >
              <Folder size={15} />
            </button>
          </div>
        </div>

        <label className="field">
          <span>Nome do arquivo</span>
          <input
            type="text"
            disabled={!image}
            value={outputName}
            placeholder="nome_do_corte"
            onChange={(e) => setOutputName(e.target.value)}
          />
          <span className="field-preview">
            Saída: <code>{sanitizedPreview}</code>
          </span>
        </label>

        <button
          className="btn btn-export"
          disabled={!canExport}
          onClick={onExportPng}
          title="Exportar recorte em PNG pelo Rust (Ctrl+E)"
        >
          <Download size={16} />
          <span>{isExporting ? "Exportando..." : "Exportar PNG (Ctrl+E)"}</span>
        </button>

        {!outputDir && image && (
          <p className="notice">Escolha uma pasta de destino para exportar.</p>
        )}

        {error && <div className="alert alert-error">{error}</div>}

        {lastExport && (
          <div className="alert alert-success">
            <strong>Exportado:</strong> <code>{lastExport.fileName}</code>
            <div className="alert-meta">
              {lastExport.width} × {lastExport.height} px • Sem perda
            </div>
          </div>
        )}
      </section>
    </aside>
  );
};
