// The family's songs: parents add MP3 files, anyone in the family can pick one to play on the baby screen.
import { Loader2Icon, MusicIcon, PlayIcon, SearchIcon, SquareIcon, Trash2Icon, UploadIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SongLibrary } from '../../shared/protocol';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/toaster';
import { digits, useT } from '@/i18n';
import { api } from '@/lib/api';
import { errorText } from '@/lib/device';
import type { Session } from '@/lib/session';

const MB = 1024 * 1024;

/** "03_Twinkle_Twinkle.mp3" becomes "03 Twinkle Twinkle". */
export const titleFromFile = (name: string) => name.replace(/\.mp3$/i, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 80);

/** `playing`: the song on the baby screen now. `ready`: the baby screen is connected. */
export function Songs({ session, playing, ready, phone, readOnly, onPlay }: {
  session: Session; playing: string | null | undefined; ready: boolean; phone?: boolean; readOnly?: boolean; onPlay: (id: string | null, loop: boolean) => void;
}) {
  const t = useT().watch.songs;
  const [lib, setLib] = useState<SongLibrary | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(0);
  const [loop, setLoop] = useState(true);
  const [removing, setRemoving] = useState<{ id: string; title: string } | null>(null);
  const pick = useRef<HTMLInputElement>(null);

  const load = () => api.songs().then(setLib, () => {});
  useEffect(() => { void load(); return session.onSongs(() => void load()); }, [session]);

  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return (lib?.songs ?? []).filter((s) => !q || s.title.toLocaleLowerCase().includes(q));
  }, [lib, query]);

  const add = async (files: FileList | null) => {
    if (!files?.length || !lib) return;
    setBusy(files.length);
    for (const file of Array.from(files)) {
      try {
        if (!/\.mp3$/i.test(file.name) && file.type !== 'audio/mpeg') throw new Error(t.notMp3);
        if (file.size > lib.maxSongBytes) throw new Error(t.tooBig(Math.round(lib.maxSongBytes / MB)));
        const title = titleFromFile(file.name) || t.untitled;
        const song = await api.uploadSong(file, title);
        toast.success(t.added(song.title));
      } catch (e) {
        toast.error(`${file.name}: ${e instanceof Error && !('status' in e) ? e.message : errorText(e)}`);
      } finally {
        setBusy((n) => n - 1);
      }
    }
    void load();
    if (pick.current) pick.current.value = '';
  };

  const remove = async () => {
    const s = removing;
    setRemoving(null);
    if (!s) return;
    try {
      if (playing === s.id) onPlay(null, loop);
      await api.deleteSong(s.id);
      toast(t.removed);
      void load();
    } catch (e) { toast.error(errorText(e)); }
  };

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-extrabold"><MusicIcon className="size-4" /> {t.title}</h3>
        <Button variant="outline" size="sm" disabled={busy > 0 || !lib} onClick={() => pick.current?.click()}>
          {busy > 0 ? <Loader2Icon className="animate-spin" /> : <UploadIcon />} {busy > 0 ? t.adding : t.add}
        </Button>
        <input ref={pick} type="file" multiple accept=".mp3,audio/mpeg" className="hidden" onChange={(e) => void add(e.target.files)} />
      </div>

      {phone && <p className="text-muted-foreground text-sm">{t.phoneNote}</p>}

      {lib && lib.songs.length === 0 && <p className="text-muted-foreground text-sm">{t.empty}</p>}

      {lib && lib.songs.length > 0 && <>
        <div className="relative">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} aria-label={t.search} className="ps-10" />
        </div>
        <label className="flex items-center gap-2 text-sm font-bold">
          <Switch checked={loop} onCheckedChange={(v) => { setLoop(v); if (playing) onPlay(playing, v); }} /> {t.repeat}
        </label>
        <ul className="grid max-h-80 gap-2 overflow-y-auto">
          {shown.map((s) => {
            const on = playing === s.id;
            return (
              <li key={s.id} className={`flex items-center gap-2 rounded-xl border p-2 ${on ? 'border-primary bg-primary/10' : 'bg-card'}`}>
                <Button size="icon" variant={on ? 'default' : 'outline'} disabled={!ready || phone} aria-label={on ? t.stop : t.play(s.title)} onClick={() => onPlay(on ? null : s.id, loop)}>
                  {on ? <SquareIcon /> : <PlayIcon />}
                </Button>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{s.title}</p>
                  <p className="text-muted-foreground text-xs">{on ? t.nowPlaying : t.size(digits((s.size / MB).toFixed(1)))}</p>
                </div>
                {!readOnly && <Button size="icon" variant="ghost" aria-label={t.remove(s.title)} onClick={() => setRemoving({ id: s.id, title: s.title })}><Trash2Icon /></Button>}
              </li>
            );
          })}
          {shown.length === 0 && <li className="text-muted-foreground text-sm">{t.noMatch}</li>}
        </ul>
        <p className="text-muted-foreground text-xs">{t.used(digits(Math.round(lib.usedBytes / MB)), digits(Math.round(lib.maxBytes / MB)))}</p>
      </>}

      <AlertDialog open={!!removing} onOpenChange={(o) => { if (!o) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.removeTitle}</AlertDialogTitle>
            <AlertDialogDescription>{removing && t.removeBody(removing.title)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.cancel}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void remove()}>{t.removeYes}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
