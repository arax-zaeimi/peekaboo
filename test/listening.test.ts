import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/client/lib/api.js';
import { Listening } from '../src/client/lib/listening.js';
import { setPlatform } from '../src/client/lib/platform.js';

const kv = new Map<string, unknown>();
const settle = () => new Promise((r) => setTimeout(r, 0));
let alerts: ReturnType<typeof vi.spyOn>;
let told: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  kv.clear();
  setPlatform({ kv: { get: async (k: string) => kv.get(k), set: async (k: string, v: unknown) => { kv.set(k, v); }, clear: async () => kv.clear() } } as never);
  alerts = vi.spyOn(api, 'pushAlert').mockResolvedValue({ sent: 1 });
  told = vi.spyOn(api, 'pushListening').mockResolvedValue({});
});
afterEach(() => { vi.restoreAllMocks(); });

/** Feeds one level a second, starting at `from` seconds. */
function feed(l: Listening, levels: (number | null | undefined)[], from = 1000): void {
  levels.forEach((v, i) => l.tick(v, (from + i) * 1000));
}

describe('listen for crying', () => {
  it('is off until someone turns it on, and remembers the choice', async () => {
    const l = new Listening();
    await l.load();
    feed(l, [99, 99, 99, 99]);
    expect(alerts).not.toHaveBeenCalled();
    l.set(true);
    l.setLimit(45);
    const again = new Listening();
    await again.load();
    expect([again.on, again.limit]).toEqual([true, 45]);
  });

  it('alerts after three loud seconds, then stays quiet for a minute', () => {
    const l = new Listening();
    l.set(true);
    feed(l, [80, 80, 10, 80, 80]);
    expect(alerts).toHaveBeenCalledTimes(0); // a short noise is not crying
    feed(l, [80, 80, 80, 80, 80], 1010);
    expect(alerts).toHaveBeenCalledTimes(1);
    feed(l, [80, 80, 80], 1080);
    expect(alerts).toHaveBeenCalledTimes(2);
  });

  it('tries again at once when an alert did not get through', async () => {
    alerts.mockRejectedValueOnce(new Error('no connection'));
    const l = new Listening();
    l.set(true);
    feed(l, [80, 80, 80]);
    await settle();
    feed(l, [80], 1003);
    expect(alerts).toHaveBeenCalledTimes(2);
  });

  it('alerts once when the microphone gives nothing, but not while a call takes it over', () => {
    const l = new Listening();
    l.set(true);
    feed(l, Array(15).fill(undefined));
    expect(l.deaf).toBe(false);
    feed(l, [10], 1015);
    feed(l, Array(60).fill(null), 1016);
    expect(l.deaf).toBe(true);
    expect(alerts).toHaveBeenCalledTimes(1);
    feed(l, [10], 1080);
    expect(l.deaf).toBe(false);
  });

  it('tells the server about on and off, retries, and says off when stopped', async () => {
    const l = new Listening();
    l.set(true);
    told.mockRejectedValueOnce(new Error('no connection'));
    l.tick(10, 1_000_000);
    await settle();
    l.tick(10, 1_001_000);
    expect(told).toHaveBeenCalledTimes(1);
    l.tick(10, 1_016_000);
    await settle();
    expect(told).toHaveBeenLastCalledWith(true);
    l.tick(10, 1_100_000);
    expect(told).toHaveBeenCalledTimes(2); // once it knows, it is not told again
    l.stop();
    expect(told).toHaveBeenLastCalledWith(false);
    feed(l, [99, 99, 99, 99], 1200);
    expect(alerts).not.toHaveBeenCalled();
  });
});
