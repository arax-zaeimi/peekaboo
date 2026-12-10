// Small per-device preferences in localStorage (never sent anywhere).
export const prefs = {
  get<T>(k: string, d: T): T {
    try { const v = localStorage.getItem('pkb.' + k); return v == null ? d : JSON.parse(v) as T; } catch { return d; }
  },
  set(k: string, v: unknown): void {
    try { if (v === undefined) localStorage.removeItem('pkb.' + k); else localStorage.setItem('pkb.' + k, JSON.stringify(v)); } catch { /* private mode */ }
  },
};
