// Camera helpers shared by the baby screen and car mode: which camera, and a low-light boost.

export type Facing = 'user' | 'environment';

/** Opens one camera. `exact` first, so a phone really switches; `ideal` as a fallback for laptops. */
export async function openCamera(facing: Facing): Promise<MediaStreamTrack> {
  const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
  let s: MediaStream;
  try {
    s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: facing }, ...size } });
  } catch {
    s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, ...size } });
  }
  return s.getVideoTracks()[0]!;
}

/** How many cameras this device has (0 if the browser won't say). */
export async function countCameras(): Promise<number> {
  const all = await navigator.mediaDevices?.enumerateDevices?.().catch(() => [] as MediaDeviceInfo[]) ?? [];
  return all.filter((d) => d.kind === 'videoinput').length;
}

/** The camera a track really uses, as far as the browser tells. */
export function facingOf(track: MediaStreamTrack | undefined, asked: Facing): Facing {
  const f = track?.getSettings().facingMode;
  return f === 'user' || f === 'environment' ? f : asked;
}

interface Range { min?: number; max?: number }
type Caps = MediaTrackCapabilities & { exposureCompensation?: Range; exposureMode?: string[] };

/**
 * Night view on the camera side: fewer frames a second, so each frame can take in more light,
 * and the brightest exposure the camera allows. Phones that offer none of this ignore it;
 * the watching phone also brightens the picture itself.
 */
export async function setLowLight(track: MediaStreamTrack | undefined, on: boolean): Promise<void> {
  if (!track || track.readyState !== 'live') return;
  const caps = (track.getCapabilities?.() ?? {}) as Caps;
  const advanced: Record<string, unknown> = {};
  if (caps.exposureMode?.includes('continuous')) advanced.exposureMode = 'continuous';
  if (caps.exposureCompensation?.max != null) advanced.exposureCompensation = on ? caps.exposureCompensation.max : 0;
  try {
    await track.applyConstraints({
      frameRate: { ideal: on ? 12 : 30 },
      ...(Object.keys(advanced).length ? { advanced: [advanced as MediaTrackConstraintSet] } : {}),
    });
  } catch { /* the camera keeps its own settings */ }
}
