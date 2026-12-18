// How loud a room is, as the 0 to 100 level parents see and alerts compare against.

/**
 * How loud the microphone feeding a connection is right now, 0 to 100, as the connection's own
 * statistics say (for phones that have no audio analyser). Null while nothing is connected.
 */
export async function audioInputLevel(pc: RTCPeerConnection): Promise<number | null> {
  if (pc.connectionState !== 'connected') return null;
  let level: number | null = null;
  (await pc.getStats()).forEach((r: { type?: string; kind?: string; audioLevel?: number }) => {
    if (r.type === 'media-source' && r.kind === 'audio' && typeof r.audioLevel === 'number') level = r.audioLevel;
  });
  return level === null ? null : soundPercent(level);
}

/** From a sound's loudness (RMS, 0 to 1): −60 dB or quieter is 0, −10 dB or louder is 100. */
export function soundPercent(rms: number): number {
  const db = 20 * Math.log10(rms + 1e-8);
  return Math.max(0, Math.min(100, ((db + 60) / 50) * 100));
}
