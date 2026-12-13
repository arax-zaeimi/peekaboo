// Sound out of the phone's loudspeaker, not the earpiece.
//
// iPhones put a page that uses the microphone into "call" mode, and may then play its sound
// through the earpiece at the top of the phone, far too quietly for a baby (or a parent) to
// hear. Safari's Audio Session API lets a page say what kind of sound it makes: asking for
// 'auto' while the microphone opens, then 'play-and-record', has iOS route the sound to the
// loudspeaker again. Browsers without the API (Android, desktop) already use the loudspeaker.

type AudioSessionType = 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record';

function session(): { type: AudioSessionType } | undefined {
  return (navigator as Navigator & { audioSession?: { type: AudioSessionType } }).audioSession;
}

function set(type: AudioSessionType): void {
  const s = session();
  if (!s) return;
  try { s.type = type; } catch { /* not allowed right now */ }
}

/** Opens the microphone (or camera and microphone) so the sound still comes out of the loudspeaker. */
export async function openWithSpeaker<T>(open: () => Promise<T>): Promise<T> {
  set('auto');
  try { return await open(); } finally { preferSpeaker(); }
}

/** Asks again for the loudspeaker: after the microphone opened, a voice arrived, or the app came back. */
export function preferSpeaker(): void {
  const s = session();
  if (!s) return;
  // Changing the type is what makes iOS look at the route again.
  if (s.type === 'play-and-record') set('auto');
  set('play-and-record');
}
