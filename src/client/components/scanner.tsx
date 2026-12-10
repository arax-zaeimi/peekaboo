import { CameraIcon, SwitchCameraIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { codeFromQr, startQrScanner, type Facing, type QrScanner } from '@/lib/scan';
import { cn } from '@/lib/utils';

/**
 * Camera viewfinder that reads Peekaboo QR codes. Frames are decoded on this device only.
 * `onCode` is called once per new code; `ignore` lists codes that already failed.
 */
export function Scanner({ onCode, facing = 'environment', ignore, className }: {
  onCode: (code: string) => void; facing?: Facing; ignore?: Set<string>; className?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [note, setNote] = useState('Starting the camera…');
  const [failed, setFailed] = useState(false);
  const [canFlip, setCanFlip] = useState(false);
  const scanner = useRef<QrScanner | null>(null);
  const cb = useRef(onCode);
  cb.current = onCode;
  const ignored = useRef(ignore);
  ignored.current = ignore;

  useEffect(() => {
    let dead = false;
    if (!navigator.mediaDevices?.getUserMedia) { setFailed(true); setNote('This browser can’t use the camera here.'); return; }
    startQrScanner(video.current!, facing, (text) => {
      const r = codeFromQr(text);
      if (!('code' in r)) {
        setNote(r.error === 'other-site' ? 'That code is for a different website.' : 'That isn’t a Peekaboo code.');
        return false;
      }
      if (ignored.current?.has(r.code)) return false;
      setNote('Code found.');
      cb.current(r.code);
      return false; // keep the camera open; the parent screen moves on
    }).then((s) => {
      if (dead) { s.stop(); return; }
      scanner.current = s;
      setCanFlip(s.canFlip);
      setNote('Point the camera at the code.');
    }).catch(() => {
      if (dead) return;
      setFailed(true);
      setNote('The camera isn’t available. Allow it in the browser, or type the code instead.');
    });
    return () => { dead = true; scanner.current?.stop(); scanner.current = null; };
  }, [facing]);

  return (
    <div className={cn('relative overflow-hidden rounded-2xl bg-black', failed ? 'aspect-[4/2]' : 'aspect-square sm:aspect-[4/3]', className)}>
      <video ref={video} muted playsInline autoPlay className={cn('size-full object-cover', failed && 'hidden')} />
      {!failed && <div aria-hidden className="absolute inset-[18%] rounded-3xl border-4 border-white/85 shadow-[0_0_0_100vmax_rgba(0,0,0,0.35)]" />}
      {failed && <CameraIcon aria-hidden className="absolute top-1/2 left-1/2 size-10 -translate-x-1/2 -translate-y-2/3 text-white/40" />}
      <p className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-4 pt-8 pb-3 text-center text-sm font-bold text-white">{note}</p>
      {canFlip && (
        <Button size="sm" variant="secondary" className="absolute top-3 right-3 opacity-90" onClick={() => void scanner.current?.flip().catch(() => {})}>
          <SwitchCameraIcon /> Switch camera
        </Button>
      )}
    </div>
  );
}
