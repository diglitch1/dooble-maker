import {
  appendBezierCurve,
  clip,
  closePath,
  concatTransformationMatrix,
  endPath,
  lineTo,
  moveTo,
  PDFDocument,
  PDFImage,
  PDFPage,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setFillingColor,
  setLineWidth,
  setStrokingColor,
  StandardFonts,
  stroke,
  fill,
  type PDFOperator,
} from 'pdf-lib';
import { ROUNDED_RADIUS, type CardShape } from './packer';
import { backSlot, sheetLayout, type SheetOptions } from './paper';
import type { CardLayout } from './render';
import type { Settings } from '../types';

export interface EncodedImage {
  bytes: Uint8Array;
  kind: 'png' | 'jpg';
}

export interface PdfInput {
  cards: CardLayout[];
  /** encoded picture per symbol index (null if unused) */
  pictures: (EncodedImage | null)[];
  settings: Settings;
  back: EncodedImage | null;
  cover: EncodedImage | null;
  rules: EncodedImage | null;
}

const PT = 72 / 25.4;
const KAPPA = 0.5522847498;

export function sheetOptions(s: Settings): SheetOptions {
  return { ...s.print, cardMm: s.front.cardMm };
}

function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export function isWhite(hex: string): boolean {
  return /^#?f{6}$/i.test(hex.trim());
}

/**
 * Path operators for a card outline. (x, y) is the top-left in mm on a page of height
 * pageH mm; PDF space is in points with y up, so we convert here.
 */
function shapeOps(shape: CardShape, xMm: number, yMm: number, sizeMm: number, pageHMm: number): PDFOperator[] {
  const x = xMm * PT;
  const s = sizeMm * PT;
  const y = (pageHMm - yMm - sizeMm) * PT; // bottom-left in PDF space
  if (shape === 'circle') {
    const r = s / 2;
    const cx = x + r;
    const cy = y + r;
    const k = r * KAPPA;
    return [
      moveTo(cx + r, cy),
      appendBezierCurve(cx + r, cy + k, cx + k, cy + r, cx, cy + r),
      appendBezierCurve(cx - k, cy + r, cx - r, cy + k, cx - r, cy),
      appendBezierCurve(cx - r, cy - k, cx - k, cy - r, cx, cy - r),
      appendBezierCurve(cx + k, cy - r, cx + r, cy - k, cx + r, cy),
      closePath(),
    ];
  }
  if (shape === 'square') {
    return [moveTo(x, y), lineTo(x + s, y), lineTo(x + s, y + s), lineTo(x, y + s), closePath()];
  }
  // Rounded corners scale with the card, so a bleed-grown outline stays parallel.
  const r = s * ROUNDED_RADIUS;
  const k = r * KAPPA;
  return [
    moveTo(x + r, y),
    lineTo(x + s - r, y),
    appendBezierCurve(x + s - r + k, y, x + s, y + r - k, x + s, y + r),
    lineTo(x + s, y + s - r),
    appendBezierCurve(x + s, y + s - r + k, x + s - r + k, y + s, x + s - r, y + s),
    lineTo(x + r, y + s),
    appendBezierCurve(x + r - k, y + s, x, y + s - r + k, x, y + s - r),
    lineTo(x, y + r),
    appendBezierCurve(x, y + r - k, x + r - k, y, x + r, y),
    closePath(),
  ];
}

function cutLine(page: PDFPage, shape: CardShape, x: number, y: number, size: number, pageH: number) {
  page.pushOperators(
    pushGraphicsState(),
    setStrokingColor(rgb(0.6, 0.6, 0.6)),
    setLineWidth(0.3),
    ...shapeOps(shape, x, y, size, pageH),
    stroke(),
    popGraphicsState(),
  );
}

async function embed(doc: PDFDocument, img: EncodedImage): Promise<PDFImage> {
  return img.kind === 'png' ? doc.embedPng(img.bytes) : doc.embedJpg(img.bytes);
}

function drawFrontCard(
  page: PDFPage,
  card: CardLayout,
  images: (PDFImage | null)[],
  x: number,
  y: number,
  s: Settings,
  pageH: number,
) {
  const { front, print } = s;
  const size = front.cardMm;
  if (!isWhite(front.bg)) {
    const b = print.bleedMm;
    page.pushOperators(
      pushGraphicsState(),
      setFillingColor(hexToRgb(front.bg)),
      ...shapeOps(front.shape, x - b, y - b, size + 2 * b, pageH),
      fill(),
      popGraphicsState(),
    );
  }
  for (const p of card.placements) {
    const img = images[card.symbols[p.item]];
    if (!img) continue;
    const px = (x + p.cx * size) * PT;
    const py = (pageH - (y + p.cy * size)) * PT;
    const w = p.w * size * PT;
    const h = p.h * size * PT;
    // Canvas rotates clockwise with y down; in PDF space (y up) that is -rot.
    const c = Math.cos(-p.rot);
    const sn = Math.sin(-p.rot);
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(c, sn, -sn, c, px, py));
    page.drawImage(img, { x: -w / 2, y: -h / 2, width: w, height: h });
    page.pushOperators(popGraphicsState());
  }
  if (front.border) {
    const bw = front.borderMm;
    page.pushOperators(
      pushGraphicsState(),
      setStrokingColor(hexToRgb(front.borderColor)),
      setLineWidth(bw * PT),
      ...shapeOps(front.shape, x + bw / 2, y + bw / 2, size - bw, pageH),
      stroke(),
      popGraphicsState(),
    );
  }
  if (print.cutLines !== 'none') cutLine(page, front.shape, x, y, size, pageH);
}

function drawBackCard(page: PDFPage, img: PDFImage, x: number, y: number, rotate180: boolean, s: Settings, pageH: number) {
  const size = s.front.cardMm;
  const b = s.print.bleedMm;
  const full = size + 2 * b;
  page.pushOperators(pushGraphicsState(), ...shapeOps(s.front.shape, x - b, y - b, full, pageH), clip(), endPath());
  if (rotate180) {
    const cx = (x + size / 2) * PT;
    const cy = (pageH - y - size / 2) * PT;
    page.pushOperators(concatTransformationMatrix(-1, 0, 0, -1, 2 * cx, 2 * cy));
  }
  page.drawImage(img, { x: (x - b) * PT, y: (pageH - y - size - b) * PT, width: full * PT, height: full * PT });
  page.pushOperators(popGraphicsState());
  if (s.print.cutLines === 'both') cutLine(page, s.front.shape, x, y, size, pageH);
}

async function alignmentSheet(doc: PDFDocument, s: Settings, keepFront: boolean, keepBack: boolean): Promise<void> {
  const o = sheetOptions(s);
  const l = sheetLayout(o);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  // Draw both, then keep only the requested sides.
  const frontPage = doc.addPage([l.pageW * PT, l.pageH * PT]);
  const backPage = doc.addPage([l.pageW * PT, l.pageH * PT]);
  const H = l.pageH;
  const grey = rgb(0.25, 0.25, 0.25);
  const lines = [
    'Alignment test: print this sheet double-sided with the same settings as the cards.',
    'Hold it against a window, look at THIS side and read where the back\'s thick cross sits on the scale.',
    'Enter that under Print > "Back shows up shifted": right / down are positive, in mm.',
  ];
  lines.forEach((t, i) => frontPage.drawText(t, { x: 10 * PT, y: (H - 6 - i * 4) * PT, size: 8, font, color: grey }));

  for (const slot of l.slots) {
    const cx = slot.x + o.cardMm / 2;
    const cy = slot.y + o.cardMm / 2;
    cutLine(frontPage, s.front.shape, slot.x, slot.y, o.cardMm, H);
    // Scales in mm, 1 mm ticks, labels every 5 mm, through the card centre.
    for (let d = -10; d <= 10; d++) {
      const len = d % 5 === 0 ? 2.5 : 1.2;
      frontPage.drawLine({ start: { x: (cx + d) * PT, y: (H - cy - len) * PT }, end: { x: (cx + d) * PT, y: (H - cy + len) * PT }, thickness: 0.4, color: grey });
      frontPage.drawLine({ start: { x: (cx - len) * PT, y: (H - cy - d) * PT }, end: { x: (cx + len) * PT, y: (H - cy - d) * PT }, thickness: 0.4, color: grey });
      if (d % 5 === 0 && d !== 0) {
        frontPage.drawText(String(d), { x: (cx + d - 1) * PT, y: (H - cy - 5.5) * PT, size: 6, font, color: grey });
        frontPage.drawText(String(d), { x: (cx + 3.5) * PT, y: (H - cy - d - 0.8) * PT, size: 6, font, color: grey });
      }
    }
    frontPage.drawLine({ start: { x: (cx - 10) * PT, y: (H - cy) * PT }, end: { x: (cx + 10) * PT, y: (H - cy) * PT }, thickness: 0.4, color: grey });
    frontPage.drawLine({ start: { x: cx * PT, y: (H - cy - 10) * PT }, end: { x: cx * PT, y: (H - cy + 10) * PT }, thickness: 0.4, color: grey });

    const b = backSlot(slot, o);
    const bx = b.x + o.cardMm / 2;
    const by = b.y + o.cardMm / 2;
    const ink = rgb(0.85, 0.1, 0.1);
    backPage.drawLine({ start: { x: (bx - 14) * PT, y: (H - by) * PT }, end: { x: (bx + 14) * PT, y: (H - by) * PT }, thickness: 1.6, color: ink });
    backPage.drawLine({ start: { x: bx * PT, y: (H - by - 14) * PT }, end: { x: bx * PT, y: (H - by + 14) * PT }, thickness: 1.6, color: ink });
  }
  backPage.drawText('Back of the alignment test', { x: 10 * PT, y: (H - 6) * PT, size: 8, font: bold, color: grey });
  if (!keepBack) doc.removePage(doc.getPages().indexOf(backPage));
  if (!keepFront) doc.removePage(doc.getPages().indexOf(frontPage));
}

export function pdfPageCount(s: Settings, cards: number): number {
  const l = sheetLayout(sheetOptions(s));
  const duplex = s.back.enabled;
  const sheets = l.perSheet > 0 ? Math.ceil(cards / l.perSheet) : 0;
  const perSheet = duplex ? (s.print.pages === 'all' ? 2 : 1) : 1;
  let pages = sheets * perSheet;
  if (s.cover.enabled) pages += duplex ? perSheet : s.cover.rules ? 2 : 1;
  if (duplex && s.print.alignmentSheet) pages += perSheet;
  return pages;
}

/**
 * Builds the print PDF. With backs on, every sheet is a front page followed by its back
 * page, so a duplex printer pairs them up. "fronts" / "backs" keep only one side, for
 * printers without duplex (print fronts, put the stack back in, print backs).
 */
export async function buildPdf(input: PdfInput, onProgress?: (done: number, total: number) => void): Promise<Uint8Array> {
  const { cards, settings: s } = input;
  const o = sheetOptions(s);
  const l = sheetLayout(o);
  if (l.perSheet === 0) throw new Error('The card is bigger than the paper. Pick a smaller card or larger paper.');
  const doc = await PDFDocument.create();
  doc.setTitle(s.cover.title || 'Dobby Dooble');
  doc.setCreator('Dobby Dooble');
  doc.setProducer('Dobby Dooble (pdf-lib)');

  const duplex = s.back.enabled && input.back != null;
  const keepFront = !duplex || s.print.pages !== 'backs';
  const keepBack = duplex && s.print.pages !== 'fronts';
  const pageSize: [number, number] = [l.pageW * PT, l.pageH * PT];

  // Alignment sheet first, so it is the first thing out of the printer.
  if (duplex && s.print.alignmentSheet) {
    await alignmentSheet(doc, s, keepFront, keepBack);
  }

  if (s.cover.enabled && input.cover) {
    const coverImg = await embed(doc, input.cover);
    if (keepFront) doc.addPage(pageSize).drawImage(coverImg, { x: 0, y: 0, width: pageSize[0], height: pageSize[1] });
    const rulesImg = s.cover.rules && input.rules ? await embed(doc, input.rules) : null;
    if (duplex ? keepBack : rulesImg) {
      const p = doc.addPage(pageSize);
      if (rulesImg) p.drawImage(rulesImg, { x: 0, y: 0, width: pageSize[0], height: pageSize[1] });
    }
  }

  const images: (PDFImage | null)[] = [];
  const used = new Set(cards.flatMap((c) => c.symbols));
  for (let i = 0; i < input.pictures.length; i++) {
    const enc = input.pictures[i];
    images.push(enc && used.has(i) && keepFront ? await embed(doc, enc) : null);
  }
  const backImg = keepBack && input.back ? await embed(doc, input.back) : null;

  const sheets = Math.ceil(cards.length / l.perSheet);
  for (let sh = 0; sh < sheets; sh++) {
    const batch = cards.slice(sh * l.perSheet, (sh + 1) * l.perSheet);
    if (keepFront) {
      const page = doc.addPage(pageSize);
      batch.forEach((card, i) => drawFrontCard(page, card, images, l.slots[i].x, l.slots[i].y, s, l.pageH));
    }
    if (keepBack && backImg) {
      const page = doc.addPage(pageSize);
      batch.forEach((_, i) => {
        const b = backSlot(l.slots[i], o);
        drawBackCard(page, backImg, b.x, b.y, b.rotate180, s, l.pageH);
      });
    }
    onProgress?.(sh + 1, sheets);
  }
  return doc.save();
}
