import { alphaMask, contentBounds, coverage, despeckle, removeBackground, type Mask } from './cutout';
import { FONTS, type StickerEdge, type SymbolSource } from '../types';

/** A symbol ready to place: trimmed picture with transparent background + collision data. */
export interface Processed {
  canvas: HTMLCanvasElement;
  aspect: number;
  coverage: number;
  mask: Mask;
  /** true if any pixel is (partly) transparent, so the PDF must keep alpha */
  hasAlpha: boolean;
}

export interface ProcessOptions {
  sticker: StickerEdge;
  stickerColor: string;
}

/** Work at most at this size: enough for a 12 cm print at ~200 dpi, fast to cut out. */
const WORK_MAX = 1400;
/** Final picture size (long side). A big symbol is ~45 mm, so this is about 400+ dpi. */
const OUT_MAX = 900;

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('Canvas is not available in this browser.');
  return g;
}

/** Processing key: re-run only when something that changes the pixels changed. */
export function processKey(s: SymbolSource, o: ProcessOptions): string {
  return JSON.stringify([
    s.id,
    s.kind,
    s.text,
    s.textColor,
    s.textFont,
    s.removeBg,
    s.tolerance,
    s.clearHoles,
    s.crop,
    s.quarterTurns,
    o.sticker,
    o.stickerColor,
  ]);
}

async function decode(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This file could not be read as a picture.');
  }
}

/** Draws the image turned by quarter turns, scaled to fit WORK_MAX. */
function rotated(bmp: ImageBitmap, quarterTurns: number): HTMLCanvasElement {
  const q = ((quarterTurns % 4) + 4) % 4;
  const scale = Math.min(1, WORK_MAX / Math.max(bmp.width, bmp.height));
  const w = bmp.width * scale;
  const h = bmp.height * scale;
  const swap = q % 2 === 1;
  const c = canvas(swap ? h : w, swap ? w : h);
  const g = ctx2d(c);
  g.translate(c.width / 2, c.height / 2);
  g.rotate((q * Math.PI) / 2);
  g.drawImage(bmp, -w / 2, -h / 2, w, h);
  return c;
}

function renderText(s: SymbolSource): HTMLCanvasElement {
  const text = (s.text ?? '').trim() || '?';
  const font = `700 240px ${FONTS[s.textFont ?? 'fredoka'].css}`;
  const probe = ctx2d(canvas(1, 1));
  probe.font = font;
  const m = probe.measureText(text);
  const pad = 20;
  const w = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight) + pad * 2;
  const h = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + pad * 2;
  const c = canvas(w, h);
  const g = ctx2d(c);
  g.font = font;
  g.fillStyle = s.textColor ?? '#000';
  g.textBaseline = 'alphabetic';
  g.fillText(text, pad + m.actualBoundingBoxLeft, pad + m.actualBoundingBoxAscent);
  return c;
}

/** Adds a solid outline around the picture's silhouette, like a die-cut sticker. */
function withSticker(src: HTMLCanvasElement, edge: StickerEdge, color: string): HTMLCanvasElement {
  if (edge === 'none') return src;
  const r = Math.max(2, Math.round(Math.max(src.width, src.height) * (edge === 'thin' ? 0.022 : 0.045)));
  const out = canvas(src.width + 2 * r, src.height + 2 * r);
  const g = ctx2d(out);
  // Silhouette in the outline colour.
  const sil = canvas(src.width, src.height);
  const sg = ctx2d(sil);
  sg.drawImage(src, 0, 0);
  sg.globalCompositeOperation = 'source-in';
  sg.fillStyle = color;
  sg.fillRect(0, 0, sil.width, sil.height);
  const steps = 32;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    g.drawImage(sil, r + Math.cos(a) * r, r + Math.sin(a) * r);
  }
  g.drawImage(sil, r, r); // fill the inside too, so holes stay solid behind the art
  g.drawImage(src, r, r);
  return out;
}

export async function processSymbol(s: SymbolSource, o: ProcessOptions): Promise<Processed> {
  let work: HTMLCanvasElement;
  if (s.kind === 'text') {
    work = renderText(s);
  } else {
    if (!s.blob) throw new Error('Picture data is missing.');
    const bmp = await decode(s.blob);
    const full = rotated(bmp, s.quarterTurns);
    bmp.close();
    const { top, right, bottom, left } = s.crop;
    const cx = (full.width * left) / 100;
    const cy = (full.height * top) / 100;
    const cw = full.width * (1 - (left + right) / 100);
    const ch = full.height * (1 - (top + bottom) / 100);
    work = canvas(cw, ch);
    ctx2d(work).drawImage(full, cx, cy, cw, ch, 0, 0, work.width, work.height);
  }

  const g = ctx2d(work);
  const img = g.getImageData(0, 0, work.width, work.height);
  const rgba = { data: img.data, width: img.width, height: img.height };
  if (s.kind === 'image' && s.removeBg) {
    removeBackground(rgba, s.tolerance, s.clearHoles);
    despeckle(rgba);
  }
  const b = contentBounds(rgba);
  if (!b) throw new Error('Nothing is left after removing the background. Lower the strength.');
  g.putImageData(img, 0, 0);

  const scale = Math.min(1, OUT_MAX / Math.max(b.w, b.h));
  let out = canvas(b.w * scale, b.h * scale);
  const og = ctx2d(out);
  og.imageSmoothingQuality = 'high';
  og.drawImage(work, b.x, b.y, b.w, b.h, 0, 0, out.width, out.height);
  out = withSticker(out, o.sticker, o.stickerColor);

  const final = ctx2d(out).getImageData(0, 0, out.width, out.height);
  const frgba = { data: final.data, width: final.width, height: final.height };
  let hasAlpha = false;
  for (let i = 3; i < final.data.length; i += 4)
    if (final.data[i] < 255) {
      hasAlpha = true;
      break;
    }
  return {
    canvas: out,
    aspect: out.width / out.height,
    coverage: coverage(frgba),
    mask: alphaMask(frgba, 48),
    hasAlpha,
  };
}
