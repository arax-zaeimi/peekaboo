import { useEffect, useRef } from 'react';
import { drawQr } from '@/lib/qr';
import { cn } from '@/lib/utils';

/**
 * A QR code in a dark frame, so it stands out on white pages. The code itself stays dark on a
 * white margin: phone cameras read that reliably, and many cannot read light-on-dark codes.
 */
export function QrCode({ text, size = 240, className }: { text: string; size?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (ref.current) drawQr(ref.current, text, size); }, [text, size]);
  return (
    <div className={cn('rounded-2xl bg-[oklch(0.22_0.02_275)] p-2 shadow-md forced-color-adjust-none', className)}>
      <div className="rounded-xl bg-white p-2">
        <canvas ref={ref} role="img" aria-label="QR code to connect a device" className="block aspect-square w-full" />
      </div>
    </div>
  );
}
