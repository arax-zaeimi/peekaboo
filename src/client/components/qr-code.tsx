import { useEffect, useRef } from 'react';
import { drawQr } from '@/lib/qr';
import { cn } from '@/lib/utils';

export function QrCode({ text, size = 240, className }: { text: string; size?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (ref.current) drawQr(ref.current, text, size); }, [text, size]);
  return (
    <div className={cn('rounded-2xl bg-white p-3 shadow-sm', className)}>
      <canvas ref={ref} role="img" aria-label="QR code to connect a device" className="block aspect-square w-full" />
    </div>
  );
}
