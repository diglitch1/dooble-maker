import { describe, expect, it } from 'vitest';
import { alphaMask, contentBounds, coverage, despeckle, estimateBackground, removeBackground, type RGBAImage } from './cutout';

/** White w*h image with a red filled rectangle. */
function canvasWithRect(w: number, h: number, r: { x: number; y: number; w: number; h: number }, bg = [255, 255, 255]): RGBAImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inside = x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
      const c = inside ? [200, 30, 30] : bg;
      data[i] = c[0];
      data[i + 1] = c[1];
      data[i + 2] = c[2];
      data[i + 3] = 255;
    }
  return { data, width: w, height: h };
}

describe('background removal', () => {
  it('estimates an off-white background', () => {
    const img = canvasWithRect(50, 50, { x: 10, y: 10, w: 10, h: 10 }, [240, 236, 228]);
    const bg = estimateBackground(img);
    expect(bg).toMatchObject({ r: 240, g: 236, b: 228, transparent: false });
  });

  it('cuts the background and trims to the subject', () => {
    const img = canvasWithRect(100, 60, { x: 30, y: 10, w: 20, h: 40 });
    removeBackground(img, 20);
    expect(img.data[3]).toBe(0);
    expect(contentBounds(img)).toEqual({ x: 30, y: 10, w: 20, h: 40 });
  });

  it('keeps enclosed white areas unless asked to clear holes', () => {
    // red ring with a white centre
    const img = canvasWithRect(60, 60, { x: 10, y: 10, w: 40, h: 40 });
    for (let y = 20; y < 40; y++)
      for (let x = 20; x < 40; x++) {
        const i = (y * 60 + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      }
    const copy = { ...img, data: new Uint8ClampedArray(img.data) };
    removeBackground(img, 20, false);
    expect(img.data[(30 * 60 + 30) * 4 + 3]).toBe(255);
    removeBackground(copy, 20, true);
    expect(copy.data[(30 * 60 + 30) * 4 + 3]).toBe(0);
  });

  it('leaves already transparent images alone', () => {
    const img = canvasWithRect(20, 20, { x: 5, y: 5, w: 10, h: 10 });
    for (let p = 0; p < 400; p++) {
      const x = p % 20;
      const y = Math.floor(p / 20);
      if (x < 5 || x >= 15 || y < 5 || y >= 15) img.data[p * 4 + 3] = 0;
    }
    removeBackground(img, 100);
    expect(img.data[(10 * 20 + 10) * 4 + 3]).toBe(255);
  });
});

describe('despeckle and masks', () => {
  it('removes small specks but keeps the subject', () => {
    const img = canvasWithRect(100, 100, { x: 20, y: 20, w: 50, h: 50 });
    removeBackground(img, 20);
    // add a 2x2 speck
    for (const [x, y] of [[90, 90], [91, 90], [90, 91], [91, 91]]) img.data[(y * 100 + x) * 4 + 3] = 255;
    despeckle(img, 0.001);
    expect(contentBounds(img)).toEqual({ x: 20, y: 20, w: 50, h: 50 });
  });

  it('builds a conservative mask and measures coverage', () => {
    const img = canvasWithRect(40, 40, { x: 0, y: 0, w: 20, h: 40 });
    removeBackground(img, 20);
    expect(coverage(img)).toBeCloseTo(0.5, 1);
    const m = alphaMask(img, 10);
    expect(m.w).toBe(10);
    expect(m.data[0]).toBe(1);
    expect(m.data[9]).toBe(0);
  });
});
