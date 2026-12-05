/// <reference lib="webworker" />
import { packCard, type PackItem, type PackOptions, type Placement } from './packer';
import { makeShuffle, mulberry32 } from './rng';

export interface PackTask {
  key: string;
  items: PackItem[];
  seed: number;
  opts: PackOptions;
}

export type PackMessage = { key: string; placements: Placement[] } | { done: true };

self.onmessage = (e: MessageEvent<PackTask[]>) => {
  for (const t of e.data) {
    const rand = mulberry32(t.seed);
    const placements = packCard(t.items, t.opts, rand, makeShuffle(rand));
    (self as unknown as DedicatedWorkerGlobalScope).postMessage({ key: t.key, placements } satisfies PackMessage);
  }
  (self as unknown as DedicatedWorkerGlobalScope).postMessage({ done: true } satisfies PackMessage);
};
