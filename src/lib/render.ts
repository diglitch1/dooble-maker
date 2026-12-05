import { ROUNDED_RADIUS, type CardShape, type Placement, type Zone } from './packer';
import type { Mask } from './cutout';
import type { Processed } from './process';
import { FONTS, type BackSettings, type CoverSettings, type FrontSettings } from '../types';
import { mulberry32 } from './rng';

/** One card: which symbols it holds and where each one sits. */
export interface CardLayout {
  /** indices into the symbol list */
  symbols: number[];
  /** placement.item indexes into `symbols` */
  placements: Placement[];
}

export function shapePath(g: CanvasRenderingContext2D, shape: CardShape, x: number, y: number, size: number) {
  g.beginPath();
  if (shape === 'circle') g.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  else if (shape === 'square') g.rect(x, y, size, size);
  else g.roundRect(x, y, size, size, size * ROUNDED_RADIUS);
  g.closePath();
}

export function drawPlacements(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  placements: Placement[],
  pictureFor: (item: number) => Processed | undefined,
) {
  for (const p of placements) {
    const pic = pictureFor(p.item);
    if (!pic) continue;
    g.save();
    g.translate(x + p.cx * size, y + p.cy * size);
    g.rotate(p.rot);
    g.drawImage(pic.canvas, (-p.w * size) / 2, (-p.h * size) / 2, p.w * size, p.h * size);
    g.restore();
  }
}

/** Draws a card front with its top-left at (x, y), `size` px wide. */
export function drawFront(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  card: CardLayout,
  pictures: (Processed | undefined)[],
  front: FrontSettings,
  outline = true,
) {
  g.save();
  shapePath(g, front.shape, x, y, size);
  g.fillStyle = front.bg;
  g.fill();
  g.clip();
  g.imageSmoothingQuality = 'high';
  drawPlacements(g, x, y, size, card.placements, (item) => pictures[card.symbols[item]]);
  g.restore();
  if (front.border) {
    const bw = (front.borderMm / front.cardMm) * size;
    g.save();
    shapePath(g, front.shape, x + bw / 2, y + bw / 2, size - bw);
    g.lineWidth = bw;
    g.strokeStyle = front.borderColor;
    g.stroke();
    g.restore();
  } else if (outline) {
    g.save();
    shapePath(g, front.shape, x + 0.5, y + 0.5, size - 1);
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(0,0,0,0.18)';
    g.stroke();
    g.restore();
  }
}

function drawPattern(g: CanvasRenderingContext2D, full: number, unit: number, back: BackSettings, symbols: Processed[]) {
  const c = full / 2;
  g.fillStyle = back.accent;
  g.strokeStyle = back.accent;
  switch (back.pattern) {
    case 'dots': {
      const step = unit * 0.09;
      const r = step * 0.18;
      for (let j = -1, row = 0; j * step < full + step; j++, row++)
        for (let i = -1; i * step < full + step; i++) {
          g.beginPath();
          g.arc(i * step + (row % 2 ? step / 2 : 0), j * step, r, 0, Math.PI * 2);
          g.fill();
        }
      break;
    }
    case 'stripes': {
      const step = unit * 0.08;
      g.lineWidth = step * 0.4;
      for (let k = -full; k < full * 2; k += step) {
        g.beginPath();
        g.moveTo(k, 0);
        g.lineTo(k + full, full);
        g.stroke();
      }
      break;
    }
    case 'checker': {
      const step = unit / 10;
      const off = (c % step) - step;
      for (let j = 0; off + j * step < full; j++)
        for (let i = 0; off + i * step < full; i++) if ((i + j) % 2 === 0) g.fillRect(off + i * step, off + j * step, step, step);
      break;
    }
    case 'rings': {
      const step = unit * 0.06;
      g.lineWidth = step * 0.4;
      for (let r = step; r < full; r += step) {
        g.beginPath();
        g.arc(c, c, r, 0, Math.PI * 2);
        g.stroke();
      }
      break;
    }
    case 'sunburst': {
      const rays = 24;
      for (let k = 0; k < rays; k += 2) {
        const a0 = (k / rays) * Math.PI * 2;
        const a1 = ((k + 1) / rays) * Math.PI * 2;
        g.beginPath();
        g.moveTo(c, c);
        g.arc(c, c, full, a0, a1);
        g.closePath();
        g.fill();
      }
      break;
    }
    case 'symbols': {
      if (!symbols.length) break;
      const rand = mulberry32(12345);
      const step = unit * 0.2;
      g.save();
      g.globalAlpha = 0.32;
      let k = 0;
      for (let j = 0, row = 0; j * step < full + step; j++, row++)
        for (let i = 0; i * step < full + step; i++) {
          const pic = symbols[k++ % symbols.length];
          const s = step * 0.7;
          const w = pic.aspect >= 1 ? s : s * pic.aspect;
          const h = pic.aspect >= 1 ? s / pic.aspect : s;
          g.save();
          g.translate(i * step + (row % 2 ? step / 2 : 0), j * step);
          g.rotate((rand() - 0.5) * 1.2);
          g.drawImage(pic.canvas, -w / 2, -h / 2, w, h);
          g.restore();
        }
      g.restore();
      break;
    }
    case 'none':
      break;
  }
}

export interface BackText {
  text: string;
  px: number;
  /** centre, in card units */
  y: number;
  /** width in card units */
  w: number;
  color: string;
  stroke: number;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function measure(font: string, text: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

/** Title and subtitle lines of the back, sized to fit, in card units. */
export function backText(back: BackSettings, shape: CardShape): BackText[] {
  const fam = FONTS[back.font].css;
  const maxW = shape === 'circle' ? 0.74 : 0.84;
  const inner = back.rim ? 1 - 2 * back.rimWidth : 1;
  const fit = (text: string, size: number) => {
    // measure at 100 px, scale to card units
    const w = measure(`700 100px ${fam}`, text) / 100;
    const px = Math.min(size, (maxW * inner) / Math.max(w, 1e-6));
    return { px, w: w * px };
  };
  const out: BackText[] = [];
  const title = back.text.trim();
  let y = 0.5 + back.textY;
  if (title) {
    const f = fit(title, back.textSize);
    out.push({ text: title, px: f.px, w: f.w, y, color: back.textColor, stroke: back.textStroke ? back.textStrokeWidth : 0 });
    y += f.px * 0.62;
  }
  const subSize = Math.max(0.035, back.textSize * 0.42);
  for (const [t, color] of [
    [back.subtitle.trim(), back.subtitleColor],
    [back.subtitle2.trim(), back.subtitle2Color],
  ] as const) {
    if (!t) continue;
    const f = fit(t, subSize);
    y += f.px * 0.62;
    out.push({ text: t, px: f.px, w: f.w, y, color, stroke: 0 });
    y += f.px * 0.5;
  }
  return out;
}

/**
 * Areas the edge pictures must avoid (card units): the centre picture, by its real
 * outline when it has a cut-out mask (so pictures can tuck in around it), and the text.
 */
export function backExclusions(back: BackSettings, shape: CardShape, image: { aspect: number; mask: Mask | null } | null): Zone[] {
  const zones: Zone[] = [];
  if (image && !back.imageFill) {
    const box = back.imageScale;
    const w = image.aspect >= 1 ? box : box * image.aspect;
    const h = image.aspect >= 1 ? box / image.aspect : box;
    const cy = 0.5 + back.imageY;
    if (image.mask) zones.push({ x: 0.5 - w / 2, y: cy - h / 2, w, h, mask: image.mask });
    else zones.push({ x: 0.5 - w / 2 - 0.01, y: cy - h / 2 - 0.01, w: w + 0.02, h: h + 0.02 });
  }
  for (const t of backText(back, shape)) {
    const pad = t.px * (0.12 + t.stroke);
    zones.push({ x: 0.5 - t.w / 2 - pad, y: t.y - t.px * 0.5 - pad, w: t.w + 2 * pad, h: t.px + 2 * pad });
  }
  return zones;
}

function sparkle(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.closePath();
  g.fill();
}

export interface EdgeSymbols {
  placements: Placement[];
  pictures: Processed[];
}

/**
 * Card back as a square canvas covering the card plus bleed on each side.
 * `bleedFrac` = bleed / card size.
 */
export function renderBack(
  sizePx: number,
  bleedFrac: number,
  back: BackSettings,
  shape: CardShape,
  image: (CanvasImageSource & { width: number; height: number }) | null,
  symbols: Processed[],
  edge: EdgeSymbols | null = null,
): HTMLCanvasElement {
  const pad = Math.round(sizePx * bleedFrac);
  const full = sizePx + pad * 2;
  const cv = document.createElement('canvas');
  cv.width = cv.height = full;
  const g = cv.getContext('2d')!;
  g.imageSmoothingQuality = 'high';

  // Your own finished back: just the picture, covering the card and its bleed, centred.
  if (back.mode === 'picture') {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, full, full);
    if (image) {
      const s = (Math.max(full / image.width, full / image.height)) * Math.max(1, back.pictureZoom);
      g.drawImage(image, (full - image.width * s) / 2, (full - image.height * s) / 2, image.width * s, image.height * s);
    }
    return cv;
  }
  const X = (u: number) => pad + u * sizePx; // card units to canvas px

  // Rim: fill everything (bleed included) with the rim colour, then the inner disc.
  g.fillStyle = back.rim ? back.rimColor : back.bg;
  g.fillRect(0, 0, full, full);
  g.save();
  if (back.rim) {
    const inset = back.rimWidth * sizePx;
    shapePath(g, shape, pad + inset, pad + inset, sizePx - 2 * inset);
    g.fillStyle = back.bg;
    g.fill();
    g.clip();
  }
  drawPattern(g, full, sizePx, back, symbols);

  const hasImage = !!image;
  const cy = 0.5 + back.imageY;
  if (hasImage && back.halo && !back.imageFill) {
    g.save();
    g.globalAlpha = 0.45;
    g.fillStyle = back.haloColor;
    g.beginPath();
    g.arc(X(0.5), X(cy), back.imageScale * 0.62 * sizePx, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  if (edge) drawPlacements(g, pad, pad, sizePx, edge.placements, (i) => edge.pictures[i]);

  if (back.sparkles) {
    const zones = backExclusions(back, shape, image ? { aspect: image.width / image.height, mask: null } : null);
    const rand = mulberry32(777);
    const inner = back.rim ? back.rimWidth : 0;
    g.fillStyle = back.sparkleColor;
    let placed = 0;
    for (let t = 0; t < 400 && placed < 8; t++) {
      const x = rand();
      const y = rand();
      const r = 0.018 + rand() * 0.022;
      if (Math.hypot(x - 0.5, y - 0.5) > 0.5 - inner - r - 0.02 && shape === 'circle') continue;
      if (x < inner + r || x > 1 - inner - r || y < inner + r || y > 1 - inner - r) continue;
      if (zones.some((z) => x > z.x - r && x < z.x + z.w + r && y > z.y - r && y < z.y + z.h + r)) continue;
      if (edge?.placements.some((p) => Math.hypot(x - p.cx, y - p.cy) < Math.max(p.w, p.h) * 0.6 + r)) continue;
      sparkle(g, X(x), X(y), r * sizePx);
      placed++;
    }
  }

  if (image) {
    const iw = image.width;
    const ih = image.height;
    if (back.imageFill) {
      const s = Math.max(full / iw, full / ih);
      g.drawImage(image, (full - iw * s) / 2, (full - ih * s) / 2, iw * s, ih * s);
    } else {
      const box = sizePx * back.imageScale;
      const s = Math.min(box / iw, box / ih);
      g.drawImage(image, X(0.5) - (iw * s) / 2, X(cy) - (ih * s) / 2, iw * s, ih * s);
    }
  }
  g.restore();

  if (back.ring) {
    g.save();
    const inset = sizePx * (back.rim ? back.rimWidth + 0.03 : 0.06);
    shapePath(g, shape, pad + inset, pad + inset, sizePx - 2 * inset);
    g.lineWidth = sizePx * 0.018;
    g.strokeStyle = back.accent;
    g.stroke();
    g.restore();
  }

  const fam = FONTS[back.font].css;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const t of backText(back, shape)) {
    const px = t.px * sizePx;
    g.font = `700 ${px}px ${fam}`;
    if (t.stroke > 0) {
      g.lineJoin = 'round';
      g.lineWidth = 2 * t.stroke * px;
      g.strokeStyle = back.textStrokeColor;
      g.strokeText(t.text, X(0.5), X(t.y));
    }
    g.fillStyle = t.color;
    g.fillText(t.text, X(0.5), X(t.y));
  }
  return cv;
}

/** Wraps text to lines that fit `maxW` with the current font. Keeps blank lines. */
export function wrapText(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of para.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word;
      if (g.measureText(test).width > maxW && line) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

function fitFont(g: CanvasRenderingContext2D, text: string, weight: number, fam: string, start: number, maxW: number): number {
  let px = start;
  g.font = `${weight} ${px}px ${fam}`;
  const w = g.measureText(text).width;
  if (w > maxW) px *= maxW / w;
  g.font = `${weight} ${px}px ${fam}`;
  return px;
}

export interface CoverInfo {
  cards: number;
  perCard: number;
  collage: Placement[] | null;
  collagePictures: Processed[];
}

/** Front cover page as a canvas. */
export function renderCover(wPx: number, hPx: number, cover: CoverSettings, info: CoverInfo): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = wPx;
  cv.height = hPx;
  const g = cv.getContext('2d')!;
  g.fillStyle = cover.bg;
  g.fillRect(0, 0, wPx, hPx);
  const fam = FONTS[cover.font].css;
  g.fillStyle = cover.ink;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';

  const title = cover.title.trim();
  if (title) {
    fitFont(g, title, 700, fam, wPx * 0.13, wPx * 0.86);
    g.fillText(title, wPx / 2, hPx * 0.17);
  }
  const sub = cover.subtitle.trim();
  if (sub) {
    fitFont(g, sub, 500, fam, wPx * 0.055, wPx * 0.8);
    g.fillText(sub, wPx / 2, hPx * 0.235);
  }

  if (cover.collage && info.collage) {
    const d = Math.min(wPx * 0.82, hPx * 0.58);
    const x = (wPx - d) / 2;
    const y = hPx * 0.28;
    g.save();
    g.beginPath();
    g.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
    g.fillStyle = '#ffffff';
    g.fill();
    g.restore();
    drawPlacements(g, x, y, d, info.collage, (i) => info.collagePictures[i]);
  }

  g.fillStyle = cover.ink;
  fitFont(g, '', 500, fam, wPx * 0.032, wPx);
  g.fillText(`${info.cards} cards, ${info.perCard} pictures on each`, wPx / 2, hPx * 0.94);
  return cv;
}

/** "How to play" page as a canvas. */
export function renderRules(wPx: number, hPx: number, cover: CoverSettings): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = wPx;
  cv.height = hPx;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, wPx, hPx);
  const fam = FONTS[cover.font].css;
  const margin = wPx * 0.1;
  g.fillStyle = '#1a1d21';
  g.textAlign = 'left';
  g.textBaseline = 'top';
  g.font = `700 ${wPx * 0.06}px ${fam}`;
  g.fillText('How to play', margin, hPx * 0.07);

  // Shrink the body text until it fits the page.
  const body = cover.rulesText;
  let px = wPx * 0.026;
  let lines: string[] = [];
  for (let k = 0; k < 30; k++) {
    g.font = `400 ${px}px ${FONTS.sans.css}`;
    lines = wrapText(g, body, wPx - 2 * margin);
    if (lines.length * px * 1.45 < hPx * 0.78) break;
    px *= 0.94;
  }
  let y = hPx * 0.07 + wPx * 0.1;
  for (const line of lines) {
    const heading = line.length > 0 && line === line.toUpperCase() && /[A-Z]/.test(line);
    g.font = `${heading ? 700 : 400} ${px}px ${heading ? FONTS[cover.font].css : FONTS.sans.css}`;
    g.fillText(line, margin, y);
    y += px * 1.45;
  }
  return cv;
}
