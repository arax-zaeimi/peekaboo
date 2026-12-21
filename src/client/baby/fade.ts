/**
 * A song always starts very quietly and rises to the chosen volume, so it never startles or hurts a
 * baby, whatever the volume was set to. `apply` gets a factor from START to 1 and is called until
 * the song is at full level; the returned function stops the rise early.
 */
export const FADE_START = 0.04;
export const FADE_MS = 12_000;

export function fadeIn(apply: (factor: number) => void, ms = FADE_MS): () => void {
  const t0 = Date.now();
  apply(FADE_START);
  const id = setInterval(() => {
    const x = Math.min(1, (Date.now() - t0) / ms);
    apply(FADE_START + (1 - FADE_START) * x * x); // slow at first, so it stays quiet a while
    if (x >= 1) clearInterval(id);
  }, 200);
  return () => clearInterval(id);
}
