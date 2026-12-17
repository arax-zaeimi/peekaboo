// Reads a pairing code from what a QR code says. Shared by the web and phone scanners.
import { normalizeCode } from '../../shared/crypto.js';

export type QrResult = { code: string } | { error: 'other-site' | 'not-peekaboo' };

/** A link to /pair#CODE or /join#CODE on `origin` (this site), or a bare code. */
export function codeFromQr(text: string, origin: string): QrResult {
  const raw = text.trim();
  if (/^https?:\/\//i.test(raw)) {
    let u: URL;
    try { u = new URL(raw); } catch { return { error: 'not-peekaboo' }; }
    if (u.origin !== origin) return { error: 'other-site' };
    if (u.pathname !== '/pair' && u.pathname !== '/join') return { error: 'not-peekaboo' };
    const code = normalizeCode(u.hash.slice(1));
    return code ? { code } : { error: 'not-peekaboo' };
  }
  const code = normalizeCode(raw);
  return code ? { code } : { error: 'not-peekaboo' };
}
