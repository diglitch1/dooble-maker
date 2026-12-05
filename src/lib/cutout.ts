/**
 * Pure pixel operations (no DOM) so they are unit-testable:
 * background removal, speck cleanup, content bounds and collision masks.
 */

export interface RGBAImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface Mask {
  w: number;
  h: number;
  /** 1 where the picture has ink, row-major. */
  data: Uint8Array;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Slider 0..100 to an RGB distance threshold. */
export function toleranceToDistance(tolerance: number): number {
  return 4 + (Math.max(0, Math.min(100, tolerance)) / 100) * 150;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
}

/** Guess the background from the border: median colour, or "already transparent". */
export function estimateBackground(img: RGBAImage): { r: number; g: number; b: number; transparent: boolean } {
  const { data, width, height } = img;
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  let clear = 0;
  let total = 0;
  const visit = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    total++;
    if (data[i + 3] < 128) {
      clear++;
      return;
    }
    rs.push(data[i]);
    gs.push(data[i + 1]);
    bs.push(data[i + 2]);
  };
  const step = Math.max(1, Math.floor((width + height) / 400));
  for (let x = 0; x < width; x += step) {
    visit(x, 0);
    visit(x, height - 1);
  }
  for (let y = 0; y < height; y += step) {
    visit(0, y);
    visit(width - 1, y);
  }
  return {
    r: median(rs),
    g: median(gs),
    b: median(bs),
    transparent: total > 0 && clear / total > 0.5,
  };
}

/**
 * Flood-fills the background from the image border and makes it transparent.
 * Edge pixels just past the threshold get partial alpha for a smooth, anti-aliased cut.
 * With `clearHoles`, background-coloured areas enclosed by the subject are removed too.
 */
export function removeBackground(img: RGBAImage, tolerance: number, clearHoles = false): void {
  const { data, width, height } = img;
  const bg = estimateBackground(img);
  const thr = toleranceToDistance(tolerance);
  const n = width * height;
  const dist = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (data[i + 3] < 16) {
      dist[p] = 0;
      continue;
    }
    const dr = data[i] - bg.r;
    const dg = data[i + 1] - bg.g;
    const db = data[i + 2] - bg.b;
    dist[p] = bg.transparent ? 999 : Math.sqrt(dr * dr + dg * dg + db * db);
  }

  const isBg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const seed = (p: number) => {
    if (!isBg[p] && dist[p] < thr) {
      isBg[p] = 1;
      queue[tail++] = p;
    }
  };
  for (let x = 0; x < width; x++) {
    seed(x);
    seed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    seed(y * width);
    seed(y * width + width - 1);
  }
  while (head < tail) {
    const p = queue[head++];
    const x = p % width;
    if (x > 0) seed(p - 1);
    if (x < width - 1) seed(p + 1);
    if (p >= width) seed(p - width);
    if (p < n - width) seed(p + width);
  }
  if (clearHoles) {
    for (let p = 0; p < n; p++) if (dist[p] < thr * 0.75) isBg[p] = 1;
  }

  const soft = thr * 0.8;
  for (let p = 0; p < n; p++) {
    const i = p * 4 + 3;
    if (isBg[p]) {
      data[i] = 0;
      continue;
    }
    // Feather pixels touching the background, based on how background-like they are.
    const x = p % width;
    const touches =
      (x > 0 && isBg[p - 1]) ||
      (x < width - 1 && isBg[p + 1]) ||
      (p >= width && isBg[p - width]) ||
      (p < n - width && isBg[p + width]);
    if (touches) {
      const t = Math.max(0, Math.min(1, (dist[p] - thr) / soft));
      data[i] = Math.round(data[i] * (0.25 + 0.75 * t));
    }
  }
}

/** Removes tiny isolated opaque blobs (JPEG noise, dust) smaller than `minFraction` of the image. */
export function despeckle(img: RGBAImage, minFraction = 0.0004): void {
  const { data, width, height } = img;
  const n = width * height;
  const minSize = Math.max(6, Math.round(n * minFraction));
  const seen = new Uint8Array(n);
  const stack = new Int32Array(n);
  const members: number[] = [];
  for (let start = 0; start < n; start++) {
    if (seen[start] || data[start * 4 + 3] < 32) continue;
    members.length = 0;
    let sp = 0;
    stack[sp++] = start;
    seen[start] = 1;
    while (sp > 0) {
      const p = stack[--sp];
      members.push(p);
      const x = p % width;
      const nb = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width];
      for (const q of nb) {
        if (q < 0 || q >= n || seen[q] || data[q * 4 + 3] < 32) continue;
        seen[q] = 1;
        stack[sp++] = q;
      }
    }
    if (members.length < minSize) for (const p of members) data[p * 4 + 3] = 0;
  }
}

/** Bounding box of pixels with alpha above the threshold, or null if the image is empty. */
export function contentBounds(img: RGBAImage, alphaThreshold = 24): Rect | null {
  const { data, width, height } = img;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Share of the image area that has ink (alpha > 64). */
export function coverage(img: RGBAImage): number {
  const { data, width, height } = img;
  let c = 0;
  for (let p = 0; p < width * height; p++) if (data[p * 4 + 3] > 64) c++;
  return c / Math.max(1, width * height);
}

/**
 * Low-res collision mask. A mask cell is set if any clearly visible pixel (alpha > 96)
 * in its block has ink, so thin strokes always count but faint halos do not.
 * The packer adds the picture spacing on top, so no extra growing is needed here.
 */
export function alphaMask(img: RGBAImage, maxSize = 64): Mask {
  const { data, width, height } = img;
  const scale = Math.min(1, maxSize / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const out = new Uint8Array(w * h);
  for (let y = 0; y < height; y++) {
    const my = Math.min(h - 1, Math.floor((y / height) * h));
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 96) out[my * w + Math.min(w - 1, Math.floor((x / width) * w))] = 1;
    }
  }
  return { w, h, data: out };
}

/** Grows a mask by `r` cells in every direction (for keeping a gap around a shape). */
export function dilateMask(m: Mask, r: number): Mask {
  const out = new Uint8Array(m.w * m.h);
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      if (!m.data[y * m.w + x]) continue;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < m.w && yy < m.h && dx * dx + dy * dy <= r * r) out[yy * m.w + xx] = 1;
        }
    }
  return { w: m.w, h: m.h, data: out };
}
