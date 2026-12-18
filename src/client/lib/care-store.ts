// The family's babies and records, as the parent app sees them. Kept in memory only:
// records live on the server (encrypted at rest) and are fetched when a screen needs them.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Baby, Entry, EntryData } from '../../shared/care.js';
import type { Plan, PlanData } from '../../shared/pets.js';
import { api } from './api.js';
import { platform } from './platform.js';
import { prefs } from './prefs.js';
import type { Session } from './session.js';

interface State { babies: Baby[] | null; selected: string | null; epoch: number }

let state: State = { babies: null, selected: prefs.get<string | null>('baby', null), epoch: 0 };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

let loading: Promise<void> | null = null;

export async function loadBabies(): Promise<void> {
  loading ??= api.babies().then(({ babies }) => {
    const selected = babies.some((b) => b.id === state.selected) ? state.selected : babies[0]?.id ?? null;
    set({ babies, selected });
  }).finally(() => { loading = null; });
  return loading;
}

export function selectBaby(id: string): void {
  prefs.set('baby', id);
  set({ selected: id });
}

/** Something changed: screens showing records fetch them again. */
export function bumpCare(): void { set({ epoch: state.epoch + 1 }); }

/** Keeps the store in step with the family: another parent's change arrives over the relay. */
export function useCareSync(s: Session): void {
  useEffect(() => {
    void loadBabies();
    const off = s.onCare((babyId) => {
      if (babyId === null || !state.babies?.some((b) => b.id === babyId)) void loadBabies();
      bumpCare();
    });
    // Coming back to the app after a while: refresh.
    const stopWake = platform().onWake(() => { void loadBabies(); bumpCare(); });
    return () => { off(); stopWake(); };
  }, [s]);
}

export function useBabies(): { babies: Baby[] | null; baby: Baby | null } {
  const st = useSyncExternalStore(subscribe, () => state);
  return { babies: st.babies, baby: st.babies?.find((b) => b.id === st.selected) ?? null };
}

export function useEpoch(): number {
  return useSyncExternalStore(subscribe, () => state.epoch);
}

/** Records for a baby in a time window (or every record of some types with `all`). */
export function useEntries(babyId: string | undefined, q: { from: number; to: number; types?: string[] } | { all: string[] }): { entries: Entry[] | null; error: unknown } {
  const epoch = useEpoch();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const key = JSON.stringify(q);
  const last = useRef('');
  useEffect(() => {
    if (!babyId) return;
    let dead = false;
    const k = `${babyId}|${key}`;
    if (last.current !== k) { setEntries(null); last.current = k; }
    const p = 'all' in q ? api.allEntries(babyId, q.all) : api.entries(babyId, q.from, q.to, q.types);
    p.then((r) => { if (!dead) { setEntries(r.entries); setError(null); } }).catch((e) => { if (!dead) setError(e); });
    return () => { dead = true; };
  }, [babyId, key, epoch]); // eslint-disable-line react-hooks/exhaustive-deps
  return { entries: last.current === `${babyId}|${key}` ? entries : null, error };
}

/** Saves a record and tells every screen to refresh. */
export function useSaveEntry() {
  return useCallback(async (e: { id?: string; babyId: string; at: number; end: number | null; data: EntryData }) => {
    const r = e.id ? await api.updateEntry({ id: e.id, at: e.at, end: e.end, data: e.data }) : await api.addEntry({ babyId: e.babyId, at: e.at, end: e.end, data: e.data });
    bumpCare();
    return r.entry;
  }, []);
}

export async function deleteEntry(id: string): Promise<void> {
  await api.deleteEntry(id);
  bumpCare();
}

/** The repeating care (medicine, flea and tick, grooming) of one pet. */
export function usePlans(babyId: string | undefined): { plans: Plan[] | null; error: unknown } {
  const epoch = useEpoch();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const last = useRef('');
  useEffect(() => {
    if (!babyId) return;
    let dead = false;
    if (last.current !== babyId) { setPlans(null); last.current = babyId; }
    api.plans(babyId).then((r) => { if (!dead) { setPlans(r.plans); setError(null); } }).catch((e) => { if (!dead) setError(e); });
    return () => { dead = true; };
  }, [babyId, epoch]);
  return { plans: last.current === babyId ? plans : null, error };
}

export async function savePlan(babyId: string, data: PlanData, id?: string): Promise<void> {
  if (id) await api.updatePlan(id, data); else await api.addPlan(babyId, data);
  bumpCare();
}

export async function deletePlan(id: string): Promise<void> {
  await api.deletePlan(id);
  bumpCare();
}

/** Forgets everything (signing out). */
export function resetCare(): void { set({ babies: null, epoch: state.epoch + 1 }); }
