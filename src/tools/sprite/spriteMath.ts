export type SpriteGridMode = "cell" | "grid";

export interface SpriteSettings {
  mode: SpriteGridMode;
  cellWidth: number;
  cellHeight: number;
  columns: number;
  rows: number;
  margin: number;
  spacing: number;
  offsetX: number;
  offsetY: number;
  skipEmpty: boolean;
}

export interface SpriteCell {
  index: number;
  row: number;
  col: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpriteGridPreview {
  cells: SpriteCell[];
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  remainderX: number;
  remainderY: number;
  isExact: boolean;
  error: string | null;
}

export const DEFAULT_SPRITE_SETTINGS: SpriteSettings = {
  mode: "cell",
  cellWidth: 16,
  cellHeight: 16,
  columns: 4,
  rows: 1,
  margin: 0,
  spacing: 0,
  offsetX: 0,
  offsetY: 0,
  skipEmpty: true,
};

/**
 * Pure mirror of Rust `compute_sprite_grid` for live canvas preview and warnings.
 */
export function computeSpriteGridPreview(
  imgW: number,
  imgH: number,
  s: SpriteSettings
): SpriteGridPreview {
  const margin = Math.max(0, Math.floor(s.margin));
  const spacing = Math.max(0, Math.floor(s.spacing));
  const offsetX = Math.max(0, Math.floor(s.offsetX));
  const offsetY = Math.max(0, Math.floor(s.offsetY));

  const startX = margin + offsetX;
  const startY = margin + offsetY;

  const emptyResult = (error: string): SpriteGridPreview => ({
    cells: [],
    columns: 0,
    rows: 0,
    cellWidth: 0,
    cellHeight: 0,
    remainderX: 0,
    remainderY: 0,
    isExact: false,
    error,
  });

  if (startX + margin >= imgW || startY + margin >= imgH) {
    return emptyResult("Margem e deslocamento excedem o tamanho da imagem.");
  }

  const availW = imgW - startX - margin;
  const availH = imgH - startY - margin;

  let cols = 0;
  let rows = 0;
  let cw = 0;
  let ch = 0;
  let remX = 0;
  let remY = 0;

  if (s.mode === "cell") {
    cw = Math.max(0, Math.floor(s.cellWidth));
    ch = Math.max(0, Math.floor(s.cellHeight));
    if (cw <= 0 || ch <= 0) {
      return emptyResult("Largura e altura da célula devem ser maiores que zero.");
    }
    cols = availW >= cw ? 1 + Math.floor((availW - cw) / (cw + spacing)) : 0;
    rows = availH >= ch ? 1 + Math.floor((availH - ch) / (ch + spacing)) : 0;
    const usedW = cols > 0 ? cols * cw + (cols - 1) * spacing : 0;
    const usedH = rows > 0 ? rows * ch + (rows - 1) * spacing : 0;
    remX = Math.max(0, availW - usedW);
    remY = Math.max(0, availH - usedH);
  } else {
    cols = Math.max(0, Math.floor(s.columns));
    rows = Math.max(0, Math.floor(s.rows));
    if (cols <= 0 || rows <= 0) {
      return emptyResult("Colunas e linhas devem ser maiores que zero.");
    }
    const totalSpX = (cols - 1) * spacing;
    const totalSpY = (rows - 1) * spacing;
    if (totalSpX >= availW || totalSpY >= availH) {
      return emptyResult("Espaçamento excede a área disponível da imagem.");
    }
    const netW = availW - totalSpX;
    const netH = availH - totalSpY;
    cw = Math.floor(netW / cols);
    ch = Math.floor(netH / rows);
    if (cw <= 0 || ch <= 0) {
      return emptyResult("Células resultantes têm tamanho zero.");
    }
    remX = netW % cols;
    remY = netH % rows;
  }

  if (cols <= 0 || rows <= 0) {
    return emptyResult("Nenhuma célula cabe na imagem com esses valores.");
  }

  const cells: SpriteCell[] = [];
  let index = 1;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      cells.push({
        index,
        row,
        col,
        x: startX + col * (cw + spacing),
        y: startY + row * (ch + spacing),
        width: cw,
        height: ch,
      });
      index += 1;
    }
  }

  return {
    cells,
    columns: cols,
    rows,
    cellWidth: cw,
    cellHeight: ch,
    remainderX: remX,
    remainderY: remY,
    isExact: remX === 0 && remY === 0,
    error: null,
  };
}
