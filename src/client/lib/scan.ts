// In-app QR scanner for pairing. Frames are decoded on this device only and never leave it.
import { normalizeCode } from '../../shared/crypto.js';

export type Facing = 'user' | 'environment';

export type QrResult = { code: string } | { error: 'other-site' | 'not-peekaboo' };

/** Reads a pairing code from QR text: a link to /pair#CODE or /join#CODE on this site, or a bare code. */
export function codeFromQr(text: string): QrResult {
  const raw = text.trim();
  if (/^https?:\/\//i.test(raw)) {
    let u: URL;
    try { u = new URL(raw); } catch { return { error: 'not-peekaboo' }; }
    if (u.origin !== location.origin) return { error: 'other-site' };
    if (u.pathname !== '/pair' && u.pathname !== '/join') return { error: 'not-peekaboo' };
    const code = normalizeCode(u.hash.slice(1));
    return code ? { code } : { error: 'not-peekaboo' };
  }
  const code = normalizeCode(raw);
  return code ? { code } : { error: 'not-peekaboo' };
}

export interface QrScanner {
  stop(): void;
  /** Flips between the front and back camera. */
  flip(): Promise<void>;
  /** True when the device has more than one camera. */
  canFlip: boolean;
}

/**
 * Shows the camera in `video` and calls `onText` for every QR code it sees.
 * Scanning stops when `onText` returns true. Throws if the camera can't be opened.
 */
export async function startQrScanner(video: HTMLVideoElement, facing: Facing, onText: (text: string) => boolean): Promise<QrScanner> {
  // The QR decoder is loaded only when a scanner opens (parents need it; baby screens never do).
  const { default: jsQR } = await import('jsqr');
  let stream: MediaStream | null = null;
  let stopped = false;
  let timer = 0;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  const open = async () => {
    const next = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    stream?.getTracks().forEach((t) => t.stop());
    stream = next;
    if (stopped) { next.getTracks().forEach((t) => t.stop()); return; }
    video.srcObject = next;
    // Mirror the front camera so it moves like a mirror; decoding uses the unmirrored frame.
    const actual = next.getVideoTracks()[0]?.getSettings().facingMode;
    video.classList.toggle('mirror', (actual || facing) === 'user');
    await video.play().catch(() => {});
  };

  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
  };

  const tick = () => {
    if (stopped) return;
    if (video.readyState >= 2 && video.videoWidth) {
      const scale = Math.min(1, 800 / Math.max(video.videoWidth, video.videoHeight));
      const w = Math.round(video.videoWidth * scale);
      const hgt = Math.round(video.videoHeight * scale);
      if (canvas.width !== w || canvas.height !== hgt) { canvas.width = w; canvas.height = hgt; }
      ctx.drawImage(video, 0, 0, w, hgt);
      const found = jsQR(ctx.getImageData(0, 0, w, hgt).data, w, hgt, { inversionAttempts: 'attemptBoth' });
      if (found?.data && onText(found.data)) { stop(); return; }
    }
    timer = window.setTimeout(tick, 180);
  };

  await open();
  tick();
  const cams = (await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[])).filter((d) => d.kind === 'videoinput');

  return {
    stop,
    canFlip: cams.length > 1,
    async flip() {
      facing = facing === 'user' ? 'environment' : 'user';
      await open();
    },
  };
}
