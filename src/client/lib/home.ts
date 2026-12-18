// What a parent wants to see on the home screen, in which order. Kept on this phone only,
// so each parent can set up their own.
import { useSyncExternalStore } from 'react';
import { prefs } from './prefs.js';

export const GADGETS = ['quick', 'since', 'totals', 'nap', 'vaccine', 'insight', 'week', 'timeline'] as const;
export type Gadget = (typeof GADGETS)[number];

export const TILES = ['feed', 'pump', 'sleep', 'diaper', 'med', 'temp', 'growth', 'note'] as const;
export type Tile = (typeof TILES)[number];

export interface HomeLayout { order: Gadget[]; hidden: Gadget[]; hiddenTiles: Tile[] }

export const DEFAULT_LAYOUT: HomeLayout = { order: [...GADGETS], hidden: [], hiddenTiles: [] };

/** Reads a saved layout, dropping anything unknown and adding anything new to the end. */
export function normalizeLayout(saved: unknown): HomeLayout {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Partial<Record<keyof HomeLayout, unknown>>;
  const known = <T extends string>(list: unknown, all: readonly T[]): T[] =>
    Array.isArray(list) ? [...new Set(list.filter((x): x is T => all.includes(x as T)))] : [];
  const order = known(s.order, GADGETS);
  return { order: [...order, ...GADGETS.filter((g) => !order.includes(g))], hidden: known(s.hidden, GADGETS), hiddenTiles: known(s.hiddenTiles, TILES) };
}

/** Moves a section one place up (-1) or down (1). */
export function moveGadget(order: Gadget[], g: Gadget, step: -1 | 1): Gadget[] {
  const i = order.indexOf(g), j = i + step;
  if (i < 0 || j < 0 || j >= order.length) return order;
  const out = [...order];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

// One layout for the whole app, so the screen that changes it and the screen that shows it agree.
let layout = normalizeLayout(prefs.get<unknown>('home', null));
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const setLayout = (l: HomeLayout) => { prefs.set('home', l); layout = l; listeners.forEach((f) => f()); };

export function useHomeLayout(): [HomeLayout, (l: HomeLayout) => void] {
  return [useSyncExternalStore(subscribe, () => layout), setLayout];
}
