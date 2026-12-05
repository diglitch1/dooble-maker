import { describe, expect, it } from 'vitest';
import { baseBox, insideShape, overlaps, packCard, type CardShape, type PackItem } from './packer';
import { makeShuffle, mulberry32 } from './rng';

function boxItem(aspect: number, coverage = 1): PackItem {
  const w = aspect >= 1 ? 32 : Math.round(32 * aspect);
  const h = aspect >= 1 ? Math.round(32 / aspect) : 32;
  return { mask: { w, h, data: new Uint8Array(w * h).fill(1) }, aspect, coverage, weight: 1 };
}

function corners(p: { cx: number; cy: number; w: number; h: number; rot: number }) {
  const c = Math.cos(p.rot);
  const s = Math.sin(p.rot);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([a, b]) => {
    const u = (a * p.w) / 2;
    const v = (b * p.h) / 2;
    return [p.cx + u * c - v * s, p.cy + u * s + v * c];
  });
}

describe('packCard', () => {
  const shapes: CardShape[] = ['circle', 'square', 'rounded'];
  it.each(shapes)('fits 8 mixed pictures inside a %s card without overlaps', (shape) => {
    const rand = mulberry32(7);
    const items = [0.5, 1, 1.6, 2.4, 1, 0.8, 1.2, 0.4].map((a) => boxItem(a));
    const placed = packCard(items, { shape, margin: 0.03, spacing: 0.015, rotation: 'free', variety: 0.5 }, rand, makeShuffle(rand));
    expect(placed).toHaveLength(8);
    expect(new Set(placed.map((p) => p.item)).size).toBe(8);
    expect(overlaps(items, placed)).toBe(false);
    for (const p of placed) for (const [x, y] of corners(p)) expect(insideShape(shape, x, y, 0.02)).toBe(true);
  });

  it('fills a decent part of the card', () => {
    const rand = mulberry32(1);
    const items = [1, 1, 1, 1, 1, 1].map((a) => boxItem(a));
    const placed = packCard(items, { shape: 'circle', margin: 0.03, spacing: 0.015, rotation: 'none', variety: 0 }, rand, makeShuffle(rand));
    const area = placed.reduce((s, p) => s + p.w * p.h, 0);
    expect(area / (Math.PI * 0.25)).toBeGreaterThan(0.4);
  });

  it('is deterministic for a seed', () => {
    const items = [1, 2, 0.5, 1].map((a) => boxItem(a));
    const run = () => {
      const r = mulberry32(99);
      return packCard(items, { shape: 'circle', margin: 0.03, spacing: 0.02, rotation: 'tilt', variety: 0.3 }, r, makeShuffle(r));
    };
    expect(run()).toEqual(run());
  });

  it('upright mode keeps pictures unrotated', () => {
    const rand = mulberry32(3);
    const items = [1, 2, 0.5].map((a) => boxItem(a));
    const placed = packCard(items, { shape: 'square', margin: 0.03, spacing: 0.02, rotation: 'none', variety: 0.3 }, rand, makeShuffle(rand));
    expect(placed.every((p) => p.rot === 0)).toBe(true);
  });
});

describe('exclusion zones', () => {
  it('keeps pictures out of excluded areas', () => {
    const rand = mulberry32(5);
    const items = [1, 1.5, 0.7, 1, 1, 1.2].map((a) => boxItem(a));
    const zone = { x: 0.3, y: 0.3, w: 0.4, h: 0.4 };
    const placed = packCard(items, { shape: 'circle', margin: 0.05, spacing: 0.01, rotation: 'free', variety: 0.3, exclude: [zone] }, rand, makeShuffle(rand));
    expect(placed).toHaveLength(6);
    // No picture (full rectangles here) may cover any point of the zone's inner part.
    for (const p of placed)
      for (const [x, y] of [[0.5, 0.5], [0.35, 0.35], [0.65, 0.35], [0.35, 0.65], [0.65, 0.65]]) {
        const dx = x - p.cx;
        const dy = y - p.cy;
        const u = dx * Math.cos(p.rot) + dy * Math.sin(p.rot);
        const v = -dx * Math.sin(p.rot) + dy * Math.cos(p.rot);
        expect(Math.abs(u) < p.w / 2 && Math.abs(v) < p.h / 2).toBe(false);
      }
  });
});

describe('baseBox', () => {
  it('gives sparse and dense pictures similar ink at the same factor', () => {
    const dense = baseBox(boxItem(1, 0.9), 1);
    const sparse = baseBox(boxItem(1, 0.45), 1);
    expect(dense.w * dense.h * 0.9).toBeCloseTo(sparse.w * sparse.h * 0.45, 5);
  });
});
