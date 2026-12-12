import qrcode from 'qrcode-generator';

/** Draws a QR code on a canvas (no inline SVG styles, so it works under a strict CSP). */
export function drawQr(canvas: HTMLCanvasElement, text: string, cssSize: number): void {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4; // the standard white margin around the code, which cameras need
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const cell = Math.max(2, Math.floor((cssSize * dpr) / (n + quiet * 2)));
  const size = cell * (n + quiet * 2);
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, size, size);
  c.fillStyle = '#111';
  for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) {
    if (qr.isDark(r, col)) c.fillRect((col + quiet) * cell, (r + quiet) * cell, cell, cell);
  }
}
