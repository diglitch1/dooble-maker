import { describe, expect, it } from 'vitest';
import { backSlot, sheetLayout, type SheetOptions } from './paper';

const base: SheetOptions = {
  paper: 'a4',
  marginMm: 8,
  gapMm: 4,
  cardMm: 85,
  bleedMm: 1.5,
  flip: 'long',
  backShiftXMm: 0,
  backShiftYMm: 0,
};

describe('sheetLayout', () => {
  it('fits 2 x 3 cards of 85 mm on A4, centred', () => {
    const l = sheetLayout(base);
    expect([l.cols, l.rows, l.perSheet]).toEqual([2, 3, 6]);
    const left = l.slots[0].x;
    const right = l.pageW - (l.slots[1].x + 85);
    expect(left).toBeCloseTo(right, 6);
  });

  it('widens the gap to fit the bleed', () => {
    expect(sheetLayout({ ...base, gapMm: 0, bleedMm: 3 }).gap).toBe(7);
  });

  it('returns no slots when the card is bigger than the paper', () => {
    expect(sheetLayout({ ...base, cardMm: 300 }).perSheet).toBe(0);
  });
});

describe('backSlot', () => {
  it('mirrors columns on a long-edge flip', () => {
    const l = sheetLayout(base);
    const b = backSlot(l.slots[0], base);
    expect(b.x).toBeCloseTo(l.slots[1].x, 6);
    expect(b.y).toBeCloseTo(l.slots[0].y, 6);
    expect(b.rotate180).toBe(false);
  });

  it('mirrors rows and turns the card on a short-edge flip', () => {
    const o = { ...base, flip: 'short' as const };
    const l = sheetLayout(o);
    const b = backSlot(l.slots[0], o);
    expect(b.x).toBeCloseTo(l.slots[0].x, 6);
    expect(b.y).toBeCloseTo(l.slots[4].y, 6);
    expect(b.rotate180).toBe(true);
  });

  it('moves the back against a measured shift', () => {
    // Back seen from the front sits 2 mm right and 1 mm down.
    const o = { ...base, backShiftXMm: 2, backShiftYMm: 1 };
    const plain = backSlot({ x: 10, y: 10 }, base);
    const fixed = backSlot({ x: 10, y: 10 }, o);
    // Long edge: back x is mirrored, so moving it left (seen from front) means +x on the back page.
    expect(fixed.x - plain.x).toBe(2);
    expect(fixed.y - plain.y).toBe(-1);
  });
});
