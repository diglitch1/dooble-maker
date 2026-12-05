import { makeField, SUPPORTED_ORDERS } from './field';

/**
 * The maths behind a spot-the-match deck: a finite projective plane of order n.
 *
 * Symbols are the plane's points, cards are its lines. A plane of order n has
 * n^2 + n + 1 points and as many lines, every line holds n + 1 points, and any two
 * lines meet in exactly one point. So any two cards share exactly one symbol.
 */

export interface DeckOption {
  order: number;
  perCard: number;
  symbols: number;
  cards: number;
}

export const DECK_OPTIONS: DeckOption[] = SUPPORTED_ORDERS.map((n) => ({
  order: n,
  perCard: n + 1,
  symbols: n * n + n + 1,
  cards: n * n + n + 1,
}));

export function optionForPerCard(perCard: number): DeckOption {
  const opt = DECK_OPTIONS.find((o) => o.perCard === perCard);
  if (!opt) throw new Error(`Unsupported symbols per card: ${perCard}`);
  return opt;
}

/** Normalised homogeneous coordinates: first non-zero entry is 1. */
function normalisedTriples(q: number): number[][] {
  const out: number[][] = [];
  for (let b = 0; b < q; b++) for (let c = 0; c < q; c++) out.push([1, b, c]);
  for (let c = 0; c < q; c++) out.push([0, 1, c]);
  out.push([0, 0, 1]);
  return out;
}

/** Every card as a sorted list of point indices 0..n^2+n. */
export function projectivePlane(order: number): number[][] {
  const F = makeField(order);
  const pts = normalisedTriples(order);
  const lines = pts; // lines use the same coordinate set (duality)
  return lines.map((l) => {
    const card: number[] = [];
    pts.forEach((p, i) => {
      const dot = F.add(F.add(F.mul(l[0], p[0]), F.mul(l[1], p[1])), F.mul(l[2], p[2]));
      if (dot === 0) card.push(i);
    });
    return card;
  });
}

/**
 * When there are fewer pictures than the plane needs, some points have no picture.
 * Every card containing such a point must go, the rest still match perfectly.
 * Picks points to drop greedily, each time the one that kills the fewest surviving cards.
 */
export function choosePointsToDrop(cards: number[][], pointCount: number, dropCount: number): Set<number> {
  const dropped = new Set<number>();
  const alive = cards.map(() => true);
  for (let k = 0; k < dropCount; k++) {
    let best = -1;
    let bestCost = Infinity;
    for (let p = 0; p < pointCount; p++) {
      if (dropped.has(p)) continue;
      let cost = 0;
      cards.forEach((c, i) => {
        if (alive[i] && c.includes(p)) cost++;
      });
      if (cost < bestCost) {
        bestCost = cost;
        best = p;
      }
    }
    if (best < 0) break;
    dropped.add(best);
    cards.forEach((c, i) => {
      if (c.includes(best)) alive[i] = false;
    });
  }
  return dropped;
}

export interface DeckPlan {
  option: DeckOption;
  /** Each card lists indices into the provided symbol list. */
  cards: number[][];
  /** Symbols actually used (indices into provided list). */
  usedSymbols: number;
  missing: number;
  unused: number;
  /** Cards lost because of missing symbols (before the max-cards cap). */
  lostCards: number;
}

/**
 * Build the deck for `symbolCount` available symbols.
 * `shuffle` lets the caller decide which picture lands on which point and the card order.
 */
export function planDeck(
  perCard: number,
  symbolCount: number,
  maxCards: number | null,
  shuffle: <T>(arr: T[]) => T[],
): DeckPlan {
  const option = optionForPerCard(perCard);
  const plane = projectivePlane(option.order);
  const missing = Math.max(0, option.symbols - symbolCount);
  const unused = Math.max(0, symbolCount - option.symbols);

  const dropped = choosePointsToDrop(plane, option.symbols, missing);
  const keptPoints = [...Array(option.symbols).keys()].filter((p) => !dropped.has(p));
  // Map kept points to symbols in a shuffled order.
  const symbolOrder = shuffle([...Array(Math.min(symbolCount, option.symbols)).keys()]);
  const pointToSymbol = new Map<number, number>();
  keptPoints.forEach((p, i) => pointToSymbol.set(p, symbolOrder[i]));

  const surviving = plane.filter((card) => card.every((p) => !dropped.has(p)));
  let cards = shuffle(surviving.map((card) => shuffle(card.map((p) => pointToSymbol.get(p)!))));
  const lostCards = plane.length - surviving.length;
  if (maxCards != null && maxCards > 0) cards = cards.slice(0, maxCards);

  const used = new Set(cards.flat());
  return { option, cards, usedSymbols: used.size, missing, unused, lostCards };
}

/** How many cards survive with `symbolCount` symbols. Cheap enough for UI hints. */
export function cardsAvailable(perCard: number, symbolCount: number): number {
  const option = optionForPerCard(perCard);
  const missing = Math.max(0, option.symbols - symbolCount);
  if (missing === 0) return option.cards;
  const plane = projectivePlane(option.order);
  const dropped = choosePointsToDrop(plane, option.symbols, missing);
  return plane.filter((c) => c.every((p) => !dropped.has(p))).length;
}

/** Verifies the defining property. Returns the first bad pair, or null if all good. */
export function findBadPair(cards: number[][]): [number, number] | null {
  for (let i = 0; i < cards.length; i++) {
    const a = new Set(cards[i]);
    for (let j = i + 1; j < cards.length; j++) {
      let shared = 0;
      for (const s of cards[j]) if (a.has(s)) shared++;
      if (shared !== 1) return [i, j];
    }
  }
  return null;
}
