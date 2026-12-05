import { deflateSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../defaults';
import { buildPdf, type EncodedImage } from './pdf';
import { pdfPageCount } from './sheets';
import { planDeck } from './plane';
import { makeShuffle, mulberry32 } from './rng';
import type { CardLayout } from './render';
import type { Settings } from '../types';

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

/** Minimal 2x2 RGBA PNG, no canvas needed. */
function tinyPng(): EncodedImage {
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, 2);
  dv.setUint32(4, 2);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = new Uint8Array([0, 255, 0, 0, 255, 0, 0, 255, 128, 0, 0, 0, 255, 255, 255, 0, 255]);
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', new Uint8Array(deflateSync(raw))),
    chunk('IEND', new Uint8Array()),
  ];
  const bytes = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    bytes.set(p, o);
    o += p.length;
  }
  return { bytes, kind: 'png' };
}

function deck(): CardLayout[] {
  const plan = planDeck(4, 13, null, makeShuffle(mulberry32(1)));
  return plan.cards.map((symbols) => ({
    symbols,
    placements: symbols.map((_, i) => ({ item: i, cx: 0.3 + 0.1 * i, cy: 0.5, w: 0.1, h: 0.1, rot: i })),
  }));
}

async function pages(s: Settings) {
  const png = tinyPng();
  const cards = deck();
  const bytes = await buildPdf({
    cards,
    pictures: Array.from({ length: 13 }, () => png),
    settings: s,
    back: png,
    cover: png,
    rules: png,
  });
  const doc = await PDFDocument.load(bytes);
  return { count: doc.getPageCount(), expected: pdfPageCount(s, cards.length) };
}

describe('buildPdf', () => {
  it('interleaves fronts and backs: 13 cards at 6 per A4 sheet = 3 sheets = 6 pages', async () => {
    const r = await pages(defaultSettings());
    expect(r.count).toBe(6);
    expect(r.expected).toBe(6);
  });

  it.each([
    ['fronts only', (s: Settings) => (s.print.pages = 'fronts')],
    ['backs only', (s: Settings) => (s.print.pages = 'backs')],
    ['no backs', (s: Settings) => (s.back.enabled = false)],
    ['cover + rules', (s: Settings) => (s.cover.enabled = true)],
    ['cover without rules', (s: Settings) => ((s.cover.enabled = true), (s.cover.rules = false))],
    ['cover, single-sided', (s: Settings) => ((s.cover.enabled = true), (s.back.enabled = false))],
    ['alignment sheet', (s: Settings) => (s.print.alignmentSheet = true)],
    ['alignment, backs only', (s: Settings) => ((s.print.alignmentSheet = true), (s.print.pages = 'backs'))],
    ['square cards, short edge', (s: Settings) => ((s.front.shape = 'square'), (s.print.flip = 'short'))],
    ['rounded, coloured front, cut lines both', (s: Settings) => ((s.front.shape = 'rounded'), (s.front.bg = '#ffeeaa'), (s.print.cutLines = 'both'), (s.front.border = true))],
  ])('%s: page count matches the estimate', async (_, tweak) => {
    const s = defaultSettings();
    tweak(s);
    const r = await pages(s);
    expect(r.count).toBe(r.expected);
  });

  it('refuses a card bigger than the paper', async () => {
    const s = defaultSettings();
    s.front.cardMm = 250;
    await expect(pages(s)).rejects.toThrow(/bigger than the paper/);
  });
});
