/**
 * Placing cards on paper, in millimetres, with the page's top-left as origin.
 * Also works out where each card's back lands for double-sided printing.
 */

export type PaperSize = 'a4' | 'a3' | 'a5' | 'letter';
export type FlipEdge = 'long' | 'short';

export const PAPERS: Record<PaperSize, { label: string; w: number; h: number }> = {
  a4: { label: 'A4 (210 x 297 mm)', w: 210, h: 297 },
  a3: { label: 'A3 (297 x 420 mm)', w: 297, h: 420 },
  a5: { label: 'A5 (148 x 210 mm)', w: 148, h: 210 },
  letter: { label: 'Letter (216 x 279 mm)', w: 215.9, h: 279.4 },
};

export interface SheetOptions {
  paper: PaperSize;
  marginMm: number;
  gapMm: number;
  cardMm: number;
  bleedMm: number;
  flip: FlipEdge;
  /** How far the back shows up shifted, seen from the front: + is right / down. */
  backShiftXMm: number;
  backShiftYMm: number;
}

export interface Slot {
  x: number;
  y: number;
}

export interface SheetLayout {
  pageW: number;
  pageH: number;
  cols: number;
  rows: number;
  perSheet: number;
  gap: number;
  slots: Slot[];
}

/** Gap actually used: always room for both cards' bleed plus a hair to cut between. */
export function effectiveGap(o: SheetOptions): number {
  return Math.max(o.gapMm, 2 * o.bleedMm + 1);
}

export function sheetLayout(o: SheetOptions): SheetLayout {
  const { w: pageW, h: pageH } = PAPERS[o.paper];
  const gap = effectiveGap(o);
  const cols = Math.max(0, Math.floor((pageW - 2 * o.marginMm + gap) / (o.cardMm + gap)));
  const rows = Math.max(0, Math.floor((pageH - 2 * o.marginMm + gap) / (o.cardMm + gap)));
  const gridW = cols * o.cardMm + (cols - 1) * gap;
  const gridH = rows * o.cardMm + (rows - 1) * gap;
  // Centre the grid so front and mirrored back positions line up.
  const x0 = (pageW - gridW) / 2;
  const y0 = (pageH - gridH) / 2;
  const slots: Slot[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) slots.push({ x: x0 + c * (o.cardMm + gap), y: y0 + r * (o.cardMm + gap) });
  return { pageW, pageH, cols, rows, perSheet: slots.length, gap, slots };
}

/**
 * Where a card's back goes on the back page (top-left, mm) and whether it must be
 * turned 180 degrees. Flipping on the long edge mirrors left-right, on the short edge
 * mirrors top-bottom and turns the page upside down. The shift correction moves the
 * back against the measured offset.
 */
export function backSlot(slot: Slot, o: SheetOptions): Slot & { rotate180: boolean } {
  const { w: pageW, h: pageH } = PAPERS[o.paper];
  if (o.flip === 'long') {
    return { x: pageW - slot.x - o.cardMm + o.backShiftXMm, y: slot.y - o.backShiftYMm, rotate180: false };
  }
  return { x: slot.x - o.backShiftXMm, y: pageH - slot.y - o.cardMm + o.backShiftYMm, rotate180: true };
}

/** Number of sheets (each one front page + optionally one back page). */
export function sheetCount(cards: number, perSheet: number): number {
  return perSheet > 0 ? Math.ceil(cards / perSheet) : 0;
}
