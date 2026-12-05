/**
 * Tiny finite fields GF(q) for the prime powers we need (q = 2, 3, 4, 5, 7, 8, 9, 11).
 *
 * Elements are the integers 0..q-1. For prime q this is plain modular arithmetic.
 * For q = p^k we read an element as a polynomial over GF(p) (base-p digits) and reduce
 * products modulo a fixed irreducible polynomial.
 */
export interface Field {
  q: number;
  add(a: number, b: number): number;
  mul(a: number, b: number): number;
}

/** Irreducible polynomials, coefficients from x^0 up to x^k (leading 1 included). */
const IRREDUCIBLE: Record<number, { p: number; poly: number[] }> = {
  4: { p: 2, poly: [1, 1, 1] }, // x^2 + x + 1
  8: { p: 2, poly: [1, 1, 0, 1] }, // x^3 + x + 1
  9: { p: 3, poly: [1, 0, 1] }, // x^2 + 1 (irreducible, -1 is not a square mod 3)
};

export const SUPPORTED_ORDERS = [2, 3, 4, 5, 7, 8, 9, 11] as const;

function isPrime(n: number): boolean {
  if (n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
}

function toDigits(a: number, p: number, k: number): number[] {
  const d: number[] = [];
  for (let i = 0; i < k; i++) {
    d.push(a % p);
    a = Math.floor(a / p);
  }
  return d;
}

function fromDigits(d: number[], p: number): number {
  let a = 0;
  for (let i = d.length - 1; i >= 0; i--) a = a * p + d[i];
  return a;
}

export function makeField(q: number): Field {
  if (isPrime(q)) {
    return { q, add: (a, b) => (a + b) % q, mul: (a, b) => (a * b) % q };
  }
  const spec = IRREDUCIBLE[q];
  if (!spec) throw new Error(`No finite field of order ${q} available`);
  const { p, poly } = spec;
  const k = poly.length - 1;

  const addRaw = (a: number, b: number) => {
    const da = toDigits(a, p, k);
    const db = toDigits(b, p, k);
    return fromDigits(da.map((x, i) => (x + db[i]) % p), p);
  };
  const mulRaw = (a: number, b: number) => {
    const da = toDigits(a, p, k);
    const db = toDigits(b, p, k);
    const prod = new Array(2 * k - 1).fill(0);
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) prod[i + j] = (prod[i + j] + da[i] * db[j]) % p;
    // Reduce: x^k = -(poly[0] + poly[1] x + ... + poly[k-1] x^(k-1)).
    for (let deg = prod.length - 1; deg >= k; deg--) {
      const c = prod[deg];
      if (!c) continue;
      prod[deg] = 0;
      for (let i = 0; i < k; i++) {
        const idx = deg - k + i;
        prod[idx] = (((prod[idx] - c * poly[i]) % p) + p) % p;
      }
    }
    return fromDigits(prod.slice(0, k), p);
  };

  // Precompute tables, q is at most 9 here.
  const addT: number[][] = [];
  const mulT: number[][] = [];
  for (let a = 0; a < q; a++) {
    addT.push([]);
    mulT.push([]);
    for (let b = 0; b < q; b++) {
      addT[a].push(addRaw(a, b));
      mulT[a].push(mulRaw(a, b));
    }
  }
  return { q, add: (a, b) => addT[a][b], mul: (a, b) => mulT[a][b] };
}
