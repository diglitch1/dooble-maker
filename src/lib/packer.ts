import type { Mask } from './cutout';

/**
 * Packs symbols onto one card without overlaps, using each picture's real outline
 * (its low-res alpha mask), not its rectangle. Coordinates are in "card units":
 * the card's bounding square is [0, 1] x [0, 1], y pointing down.
 */

export type CardShape = 'circle' | 'square' | 'rounded';
export type RotationMode = 'none' | 'tilt' | 'free';

export interface PackItem {
  mask: Mask;
  /** width / height of the trimmed picture */
  aspect: number;
  /** share of the picture's box that has ink, 0..1 */
  coverage: number;
  /** user size preference, 1 = normal */
  weight: number;
}

export interface PackOptions {
  shape: CardShape;
  /** empty border inside the card edge, in card units */
  margin: number;
  /** minimum gap between pictures, in card units */
  spacing: number;
  rotation: RotationMode;
  /** 0 = all the same size, 1 = big size differences */
  variety: number;
  /** collision grid resolution across the card */
  grid?: number;
}

export interface Placement {
  /** index into the items array */
  item: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** clockwise, radians (canvas convention) */
  rot: number;
}

export const ROUNDED_RADIUS = 0.12;

/** Is the point inside the card shape, shrunk by `inset`? */
export function insideShape(shape: CardShape, x: number, y: number, inset: number): boolean {
  if (shape === 'circle') {
    const dx = x - 0.5;
    const dy = y - 0.5;
    return Math.sqrt(dx * dx + dy * dy) <= 0.5 - inset;
  }
  const lo = inset;
  const hi = 1 - inset;
  if (x < lo || x > hi || y < lo || y > hi) return false;
  if (shape === 'square') return true;
  const r = Math.max(0, ROUNDED_RADIUS - inset);
  const cx = Math.min(Math.max(x, lo + r), hi - r);
  const cy = Math.min(Math.max(y, lo + r), hi - r);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

export function shapeArea(shape: CardShape, inset: number): number {
  const s = 1 - 2 * inset;
  if (shape === 'circle') return Math.PI * (s / 2) ** 2;
  if (shape === 'square') return s * s;
  const r = Math.max(0, ROUNDED_RADIUS - inset);
  return s * s - (4 - Math.PI) * r * r;
}

/** Evenly spread size factors for one card, so every card mixes big and small. */
export function sizeFactors(count: number, variety: number, shuffle: <T>(a: T[]) => T[]): number[] {
  const spread = Math.max(0, Math.min(1, variety)) * 0.6;
  const f = [...Array(count).keys()].map((k) => (count === 1 ? 1 : 1 - (spread * k) / (count - 1)));
  return shuffle(f);
}

/**
 * Picture box at size factor 1. Normalised so pictures with the same factor show the
 * same amount of ink: a thin banana and a fat tomato read as equally big.
 * Coverage is floored so sparse pictures (a few dots) do not blow up.
 */
export function baseBox(item: PackItem, factor: number): { w: number; h: number } {
  const cov = Math.max(0.35, Math.min(1, item.coverage));
  const w = factor * item.weight * Math.sqrt(item.aspect / cov);
  return { w, h: w / item.aspect };
}

class Grid {
  readonly n: number;
  readonly cells: Uint8Array;
  constructor(n: number, cells?: Uint8Array) {
    this.n = n;
    this.cells = cells ?? new Uint8Array(n * n);
  }
  clone() {
    return new Grid(this.n, new Uint8Array(this.cells));
  }
}

function baseGrid(n: number, shape: CardShape, margin: number): Grid {
  const g = new Grid(n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      if (!insideShape(shape, (i + 0.5) / n, (j + 0.5) / n, margin)) g.cells[j * n + i] = 1;
    }
  return g;
}

/** Visit grid cells covered by the picture's ink. Return false from `fn` to stop early. */
function forEachCell(
  n: number,
  item: PackItem,
  cx: number,
  cy: number,
  w: number,
  h: number,
  rot: number,
  fn: (index: number) => boolean,
): boolean {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const hw = (Math.abs(c) * w + Math.abs(s) * h) / 2;
  const hh = (Math.abs(s) * w + Math.abs(c) * h) / 2;
  const i0 = Math.floor((cx - hw) * n);
  const i1 = Math.ceil((cx + hw) * n);
  const j0 = Math.floor((cy - hh) * n);
  const j1 = Math.ceil((cy + hh) * n);
  const { mask } = item;
  for (let j = j0; j <= j1; j++) {
    const y = (j + 0.5) / n - cy;
    for (let i = i0; i <= i1; i++) {
      const x = (i + 0.5) / n - cx;
      const u = x * c + y * s;
      const v = -x * s + y * c;
      const mx = Math.floor((u / w + 0.5) * mask.w);
      const my = Math.floor((v / h + 0.5) * mask.h);
      if (mx < 0 || my < 0 || mx >= mask.w || my >= mask.h || !mask.data[my * mask.w + mx]) continue;
      // Outside the grid counts as blocked.
      const idx = i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i;
      if (!fn(idx)) return false;
    }
  }
  return true;
}

function fits(blocked: Grid, item: PackItem, p: Omit<Placement, 'item'>): boolean {
  return forEachCell(blocked.n, item, p.cx, p.cy, p.w, p.h, p.rot, (idx) => idx >= 0 && !blocked.cells[idx]);
}

/** Blocked = outside the card + every placed picture grown by the spacing. */
function buildBlocked(base: Grid, items: PackItem[], placed: Placement[], spacingCells: number): Grid {
  const n = base.n;
  const occ = new Uint8Array(n * n);
  for (const p of placed) {
    forEachCell(n, items[p.item], p.cx, p.cy, p.w, p.h, p.rot, (idx) => {
      if (idx >= 0) occ[idx] = 1;
      return true;
    });
  }
  const out = base.clone();
  const r = spacingCells;
  const disk: number[][] = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + 0.5) disk.push([dx, dy]);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      if (!occ[j * n + i]) continue;
      for (const [dx, dy] of disk) {
        const x = i + dx;
        const y = j + dy;
        if (x >= 0 && y >= 0 && x < n && y < n) out.cells[y * n + x] = 1;
      }
    }
  return out;
}

function randomRotation(mode: RotationMode, rand: () => number): number {
  if (mode === 'none') return 0;
  if (mode === 'tilt') return (rand() - 0.5) * 0.7; // about +-20 degrees
  return rand() * Math.PI * 2;
}

/**
 * Pack every item onto one card. Deterministic for a given `rand`.
 * Strategy: try a global size, place biggest first at good spots (pull towards centre,
 * with some randomness), shrink and retry on failure, then grow each picture into the
 * space left over.
 */
export function packCard(items: PackItem[], opts: PackOptions, rand: () => number, shuffle: <T>(a: T[]) => T[]): Placement[] {
  if (items.length === 0) return [];
  const n = opts.grid ?? (items.length > 9 ? 160 : 128);
  const base = baseGrid(n, opts.shape, opts.margin);
  const spacingCells = Math.max(1, Math.round(opts.spacing * n));
  const factors = sizeFactors(items.length, opts.variety, shuffle);
  const boxes = items.map((it, i) => baseBox(it, factors[i]));
  const order = [...items.keys()].sort((a, b) => boxes[b].w * boxes[b].h - boxes[a].w * boxes[a].h);

  // Start where the ink would fill ~55% of the usable area, then shrink until it fits.
  const ink = items.reduce((sum, it, i) => sum + boxes[i].w * boxes[i].h * Math.max(0.35, it.coverage), 0);
  let scale = Math.sqrt((0.55 * shapeArea(opts.shape, opts.margin)) / ink);
  // Never let a picture be wider than the card.
  const widest = Math.max(...boxes.map((b) => Math.max(b.w, b.h)));
  scale = Math.min(scale, 0.9 / widest);

  const usable = 1 - 2 * opts.margin;
  const tryPlaceAll = (s: number): Placement[] | null => {
    const placed: Placement[] = [];
    let blocked = base.clone();
    for (const idx of order) {
      const w = boxes[idx].w * s;
      const h = boxes[idx].h * s;
      let best: Placement | null = null;
      let bestScore = Infinity;
      let found = 0;
      for (let t = 0; t < 320 && found < 8; t++) {
        const cx = opts.margin + rand() * usable;
        const cy = opts.margin + rand() * usable;
        if (blocked.cells[Math.min(n - 1, Math.floor(cy * n)) * n + Math.min(n - 1, Math.floor(cx * n))]) continue;
        const cand = { item: idx, cx, cy, w, h, rot: randomRotation(opts.rotation, rand) };
        if (!fits(blocked, items[idx], cand)) continue;
        found++;
        const score = Math.hypot(cx - 0.5, cy - 0.5) + rand() * 0.18;
        if (score < bestScore) {
          bestScore = score;
          best = cand;
        }
      }
      if (!best) return null;
      placed.push(best);
      blocked = buildBlocked(base, items, placed, spacingCells);
    }
    return placed;
  };

  let placed: Placement[] | null = null;
  for (let attempt = 0; attempt < 60 && !placed; attempt++) {
    placed = tryPlaceAll(scale);
    if (!placed) scale *= 0.93;
  }
  if (!placed) return [];

  // Grow pass: let each picture expand (and nudge) into free space, up to 45% bigger.
  for (let round = 0; round < 2; round++) {
    for (const k of shuffle([...placed.keys()])) {
      const p = placed[k];
      const others = placed.filter((_, i) => i !== k);
      const blocked = buildBlocked(base, items, others, spacingCells);
      const limitW = boxes[p.item].w * scale * 1.45;
      let grown = true;
      while (grown && p.w * 1.05 <= limitW) {
        grown = false;
        const w = p.w * 1.05;
        const h = p.h * 1.05;
        const tries = [{ cx: p.cx, cy: p.cy }];
        for (let t = 0; t < 10; t++) tries.push({ cx: p.cx + (rand() - 0.5) * 0.04, cy: p.cy + (rand() - 0.5) * 0.04 });
        for (const pos of tries) {
          const cand = { ...p, ...pos, w, h };
          if (fits(blocked, items[p.item], cand)) {
            Object.assign(p, cand);
            grown = true;
            break;
          }
        }
      }
    }
  }
  return placed;
}

/** Test helper: true if any two placements' ink overlaps on a fine grid. */
export function overlaps(items: PackItem[], placed: Placement[], n = 256): boolean {
  const owner = new Int32Array(n * n).fill(-1);
  let hit = false;
  placed.forEach((p, k) => {
    forEachCell(n, items[p.item], p.cx, p.cy, p.w, p.h, p.rot, (idx) => {
      if (idx < 0) return true;
      if (owner[idx] >= 0 && owner[idx] !== k) hit = true;
      owner[idx] = k;
      return true;
    });
  });
  return hit;
}
