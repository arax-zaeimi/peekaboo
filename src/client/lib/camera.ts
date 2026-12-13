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
type Caps = MediaTrackCapabilities & { exposureCompensation?: Range; exposureMode?: string[]; brightness?: Range; focusMode?: string[] };

/**
 * What night view asks of a camera, from what it says it can do: fewer frames a second (so each
 * frame takes in more light), its brightest exposure and picture brightness, and focus that keeps
 * hunting in the dark. `before`: the brightness the camera had before night view, to go back to.
 * Phones that offer none of these get only the frame rate (iPhones, which list no capabilities).
 */
export function lowLightConstraints(caps: Caps, on: boolean, before?: number): MediaTrackConstraints {
  const advanced: Record<string, unknown> = {};
  if (caps.exposureMode?.includes('continuous')) advanced.exposureMode = 'continuous';
  if (caps.exposureCompensation?.max != null) advanced.exposureCompensation = on ? caps.exposureCompensation.max : 0;
  if (caps.brightness?.max != null) {
    const back = before ?? (caps.brightness.min != null ? (caps.brightness.min + caps.brightness.max) / 2 : undefined);
    const v = on ? caps.brightness.max : back;
    if (v != null) advanced.brightness = v;
  }
  if (on && caps.focusMode?.includes('continuous')) advanced.focusMode = 'continuous';
  return {
    frameRate: on ? { ideal: 10, max: 15 } : { ideal: 30 },
    ...(Object.keys(advanced).length ? { advanced: [advanced as MediaTrackConstraintSet] } : {}),
  };
}

/** Each camera's brightness before night view, so turning it off puts it back. */
const brightnessBefore = new WeakMap<MediaStreamTrack, number>();

/**
 * Night view on the camera side (see lowLightConstraints). Phones that offer none of it ignore it;
 * the watching phone also brightens the picture itself. In real darkness no phone camera sees
 * anything (they block infrared): that is what the night light is for (lib/light.ts).
 */
export async function setLowLight(track: MediaStreamTrack | undefined, on: boolean): Promise<void> {
  if (!track || track.readyState !== 'live') return;
  const caps = (track.getCapabilities?.() ?? {}) as Caps;
  if (on && !brightnessBefore.has(track)) {
    const b = (track.getSettings() as MediaTrackSettings & { brightness?: number }).brightness;
    if (typeof b === 'number') brightnessBefore.set(track, b);
  }
  try {
    await track.applyConstraints(lowLightConstraints(caps, on, brightnessBefore.get(track)));
  } catch { /* the camera keeps its own settings */ }
  if (!on) brightnessBefore.delete(track);
}
