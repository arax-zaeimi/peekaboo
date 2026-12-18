// How loud a room is, as the 0 to 100 level parents see and alerts compare against.

/** From a sound's loudness (RMS, 0 to 1): −60 dB or quieter is 0, −10 dB or louder is 100. */
export function soundPercent(rms: number): number {
  const db = 20 * Math.log10(rms + 1e-8);
  return Math.max(0, Math.min(100, ((db + 60) / 50) * 100));
}
