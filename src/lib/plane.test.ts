import { describe, expect, it } from 'vitest';
import { makeField, SUPPORTED_ORDERS } from './field';
import { cardsAvailable, DECK_OPTIONS, findBadPair, planDeck, projectivePlane } from './plane';
import { makeShuffle, mulberry32 } from './rng';

describe('finite fields', () => {
  it.each(SUPPORTED_ORDERS)('GF(%i) has inverses for every non-zero element', (q) => {
    const F = makeField(q);
    for (let a = 1; a < q; a++) {
      const inv = [...Array(q).keys()].filter((b) => F.mul(a, b) === 1);
      expect(inv).toHaveLength(1);
    }
  });
});

describe('projective planes', () => {
  it.each(SUPPORTED_ORDERS)('order %i: right sizes and every pair shares exactly one', (n) => {
    const cards = projectivePlane(n);
    expect(cards).toHaveLength(n * n + n + 1);
    for (const c of cards) expect(c).toHaveLength(n + 1);
    expect(findBadPair(cards)).toBeNull();
    // every symbol appears on n+1 cards
    const counts = new Array(n * n + n + 1).fill(0);
    cards.flat().forEach((p) => counts[p]++);
    expect(counts.every((c) => c === n + 1)).toBe(true);
  });
});

describe('planDeck', () => {
  const shuffle = makeShuffle(mulberry32(42));

  it('uses exactly the needed symbols and reports leftovers', () => {
    const plan = planDeck(6, 32, null, shuffle);
    expect(plan.cards).toHaveLength(31);
    expect(plan.unused).toBe(1);
    expect(plan.missing).toBe(0);
    expect(plan.usedSymbols).toBe(31);
    expect(findBadPair(plan.cards)).toBeNull();
    expect(plan.cards.flat().every((s) => s >= 0 && s < 32)).toBe(true);
  });

  it('drops as few cards as possible when pictures are missing', () => {
    // 6 per card needs 31; with 28 we must drop 3 points and every card through them.
    const plan = planDeck(6, 28, null, shuffle);
    expect(plan.missing).toBe(3);
    expect(plan.lostCards).toBe(15); // triangle beats a line: 6 + 5 + 4
    expect(plan.cards).toHaveLength(16);
    expect(findBadPair(plan.cards)).toBeNull();
    expect(plan.cards.flat().every((s) => s < 28)).toBe(true);
    expect(cardsAvailable(6, 28)).toBe(16);
  });

  it('respects a max cards cap', () => {
    const plan = planDeck(8, 57, 55, shuffle);
    expect(plan.cards).toHaveLength(55);
    expect(findBadPair(plan.cards)).toBeNull();
  });

  it('every option builds a valid full deck', () => {
    for (const o of DECK_OPTIONS) {
      const plan = planDeck(o.perCard, o.symbols, null, shuffle);
      expect(plan.cards).toHaveLength(o.cards);
      expect(new Set(plan.cards.flat()).size).toBe(o.symbols);
    }
  });
});
