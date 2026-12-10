import {
  CheckIcon, CopyIcon, EyeIcon, LockIcon, PencilIcon, PlusIcon, QrCodeIcon, ScanLineIcon, SettingsIcon, Share2Icon,
  SmartphoneIcon, TabletIcon, Trash2Icon, UserPlusIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Page } from '@/components/page';
import { QrCode } from '@/components/qr-code';
import { toast } from '@/components/toaster';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { errorText, timeAgo } from '@/lib/device';
import { useHash, useNow, useSession } from '@/lib/hooks';
import { approveClaim, createInvite, denyClaim, forgetDevice, inviteCode, reviewClaims, type ClaimReview, type FamilyDevice } from '@/lib/identity';
import { prefs } from '@/lib/prefs';
import type { Session } from '@/lib/session';
import { cn } from '@/lib/utils';
import { Connect } from './connect';
import { Watch } from './watch';

let firstOpen = true;

export function ParentApp({ session }: { session: Session }) {
  const s = useSession(session);
  const hash = useHash();
  const approvals = useApprovals(s);

  // Opening the app goes straight back to the live view: the baby screen watched last,
  // or the only one there is.
  useEffect(() => {
    if (!firstOpen) return;
    firstOpen = false;
    if (location.hash.length > 1) return;
    const babies = s.devices.filter((d) => d.role === 'baby' && d.trusted);
    const last = prefs.get<string | null>('lastWatch', null);
    const target = babies.find((d) => d.id === last) ?? (babies.length === 1 ? babies[0] : undefined);
    if (target) location.replace(`#watch/${target.id}`);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (hash.startsWith('watch/')) return <Watch key={hash} session={s} babyId={hash.slice(6)} approvals={<Approvals list={approvals} s={s} />} />;
  if (hash === 'invite') return <InviteParent s={s} approvals={approvals} />;
  if (hash === 'add-baby') return <AddBaby />;
  if (hash === 'scan') return <Page back="#add-baby" title="Scan the baby screen"><Connect me={s.me} session={s} /></Page>;
  if (hash === 'settings') return <Settings s={s} />;
  return <Home s={s} approvals={approvals} />;
}

// ---------- approvals ----------
/**
 * Devices that used one of this device's codes. Verified claims from codes made to be
 * approved straight away (adding a baby screen) are approved here; the rest wait for a tap.
 */
function useApprovals(s: Session): ClaimReview[] {
  const [list, setList] = useState<ClaimReview[]>([]);
  useEffect(() => {
    let dead = false;
    const run = async () => {
      const all = await reviewClaims().catch(() => []);
      for (const r of all.filter((x) => x.verified && x.auto)) {
        await approveClaim(s.identity, s.familyId, r.claim).then(() => toast.success(`${r.claim.device.name} is connected.`)).catch(() => {});
      }
      if (!dead) setList(all.filter((x) => !(x.verified && x.auto)));
    };
    void run();
    const off = s.sig.on((m) => {
      if (m.t === 'invite-claimed' || m.t === 'devices-changed') void run();
      if (m.t === 'invite-claimed' && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        new Notification('Peekaboo', { body: 'Someone used your invite. Open Peekaboo to allow them.', tag: 'peekaboo-invite' });
      }
    });
    return () => { dead = true; off(); };
  }, [s]);
  return list;
}

function Approvals({ list, s }: { list: ClaimReview[]; s: Session }) {
  if (!list.length) return null;
  return (
    <div className="grid gap-3">
      {list.map((r) => <ApprovalCard key={r.claim.device.id} r={r} s={s} />)}
    </div>
  );
}

function ApprovalCard({ r, s }: { r: ClaimReview; s: Session }) {
  const [busy, setBusy] = useState(false);
  const d = r.claim.device;
  const kind = d.role === 'baby' ? 'a baby screen' : 'a parent';
  const allow = async () => {
    setBusy(true);
    try { await approveClaim(s.identity, s.familyId, r.claim); toast.success(`${d.name} is connected.`); await s.refresh(); }
    catch (e) { toast.error(errorText(e)); setBusy(false); }
  };
  const deny = async () => {
    setBusy(true);
    try { await denyClaim(r.claim); toast('Removed.'); await s.refresh(); }
    catch (e) { toast.error(errorText(e)); setBusy(false); }
  };
  return (
    <Alert variant={r.verified ? 'info' : 'warning'}>
      <UserPlusIcon />
      <AlertTitle>{r.verified ? `${d.name} wants to join as ${kind}` : `${d.name} joined, but couldn’t be checked`}</AlertTitle>
      <AlertDescription>
        <p>{r.verified ? 'They used your invite. Allow them to watch your baby?' : 'This device can’t confirm it used your invite. Remove it if you don’t recognise it.'}</p>
        <div className="mt-2 flex gap-2">
          {r.verified && <Button size="sm" disabled={busy} onClick={() => void allow()}><CheckIcon /> Allow</Button>}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void deny()}>Not mine</Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}

// ---------- home ----------
function Home({ s, approvals }: { s: Session; approvals: ClaimReview[] }) {
  const babies = s.devices.filter((d) => d.role === 'baby');
  const parents = s.devices.filter((d) => d.role === 'parent');
  return (
    <Page right={<Button variant="ghost" size="icon" asChild aria-label="Settings"><a href="#settings"><SettingsIcon /></a></Button>}>
      <div className="grid gap-6">
        {!s.sig.up && <p className="bg-warning/15 rounded-lg px-4 py-2 text-center text-sm font-bold">Reconnecting to Peekaboo…</p>}
        <Approvals list={approvals} s={s} />

        <section className="grid gap-3">
          <h2 className="text-xl font-extrabold">Baby screens</h2>
          {babies.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {babies.map((d) => <BabyCard key={d.id} d={d} online={s.online.has(d.id)} />)}
            </div>
          ) : (
            <Card>
              <CardContent className="grid justify-items-center gap-3 py-4 text-center">
                <span className="bg-secondary grid size-14 place-items-center rounded-2xl"><TabletIcon className="size-7" /></span>
                <h3 className="text-lg font-extrabold">Connect a baby screen</h3>
                <p className="text-muted-foreground max-w-sm">Open Peekaboo on a spare tablet or phone, choose <strong>This is the baby’s screen</strong>, then scan its code.</p>
                <Button asChild><a href="#scan"><ScanLineIcon /> Scan its code</a></Button>
              </CardContent>
            </Card>
          )}
        </section>

        <section className="grid gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold">Family</h2>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" asChild><a href="#add-baby"><PlusIcon /> Baby screen</a></Button>
              <Button size="sm" asChild><a href="#invite"><UserPlusIcon /> Invite a parent</a></Button>
            </div>
          </div>
          <Card className="py-2">
            <CardContent className="divide-y px-0">
              {parents.map((d) => {
                const me = d.id === s.identity.id;
                const on = me || (d.trusted && s.online.has(d.id));
                return (
                  <div key={d.id} className="flex items-center gap-3 px-5 py-3">
                    <SmartphoneIcon className="text-muted-foreground size-5" />
                    <span className="flex-1 font-bold">{d.name}{me && <span className="text-muted-foreground font-medium"> · this device</span>}</span>
                    <span className={cn('size-2.5 rounded-full', on ? 'bg-success' : 'bg-muted-foreground/40')} title={on ? 'Online' : `Last seen ${timeAgo(d.lastSeen)}`} />
                  </div>
                );
              })}
            </CardContent>
          </Card>
          <p className="text-muted-foreground text-sm">Every parent can watch and control the baby screens, at the same time.</p>
        </section>

        <p className="text-muted-foreground flex items-start justify-center gap-2 text-center text-sm">
          <LockIcon className="mt-0.5 size-4 shrink-0" /> Encrypted end to end. Only devices your family approved can see the camera.
        </p>
      </div>
    </Page>
  );
}

function BabyCard({ d, online }: { d: FamilyDevice; online: boolean }) {
  const live = online && d.trusted;
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><TabletIcon className="size-5" /> {d.name}</CardTitle>
        <CardDescription>{!d.trusted ? 'Waiting for approval' : online ? 'On now' : `Off · last seen ${timeAgo(d.lastSeen)}`}</CardDescription>
        <CardAction>{live ? <Badge variant="success"><span className="live-dot bg-success size-1.5 rounded-full" /> On</Badge> : <Badge variant="secondary">Off</Badge>}</CardAction>
      </CardHeader>
      <CardContent>
        <Button className="w-full" size="lg" asChild={live} disabled={!live}>
          {live ? <a href={`#watch/${d.id}`}><EyeIcon /> Watch</a> : <span>Turn it on to watch</span>}
        </Button>
      </CardContent>
    </Card>
  );
}

// ---------- invite another parent ----------
interface LinkInvite { code: string; lookupId: string; expiresAt: number }

function InviteParent({ s, approvals }: { s: Session; approvals: ClaimReview[] }) {
  const [inv, setInv] = useState<LinkInvite | null>(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const now = useNow(30_000);
  const making = useRef(false);

  const make = async (fresh = false) => {
    if (making.current) return;
    making.current = true;
    setErr('');
    try {
      // Reuse the link made earlier on this device while it still works, so it can be sent again.
      const saved = prefs.get<LinkInvite | null>('linkInvite', null);
      if (!fresh && saved && saved.expiresAt > Date.now() + 3600_000 && (await inviteCode(saved.lookupId)) === saved.code) { setInv(saved); return; }
      const created = await createInvite(s.familyId, s.devices, 'parent', { ttl: 'long' });
      prefs.set('linkInvite', created);
      setInv(created);
    } catch (e) { setErr(errorText(e)); } finally { making.current = false; }
  };
  useEffect(() => { void make(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const url = inv ? `${location.origin}/join#${inv.code}` : '';
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: 'Peekaboo', text: 'Join me on Peekaboo to watch our baby. This link works once.', url }); return; }
      catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    await copy();
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { toast.error('Couldn’t copy. Press and hold the link to copy it.'); }
  };
  const hoursLeft = inv ? Math.max(0, Math.round((inv.expiresAt - now) / 3600_000)) : 0;

  return (
    <Page back="#" title="Invite a parent">
      <div className="grid gap-5">
        <Approvals list={approvals} s={s} />
        <div>
          <h1 className="text-2xl font-extrabold">Invite another parent</h1>
          <p className="text-muted-foreground mt-1">Send them this link, or let them scan the code. When they open it, you’ll be asked here to allow them.</p>
        </div>
        {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
        {inv && (
          <Card>
            <CardContent className="grid gap-5 sm:grid-cols-[220px_1fr] sm:items-center">
              <QrCode text={url} size={220} className="mx-auto w-[220px]" />
              <div className="grid gap-3">
                <Button size="lg" onClick={() => void share()}><Share2Icon /> Send the link</Button>
                <div className="flex gap-2">
                  <Input readOnly value={url} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />
                  <Button variant="outline" size="icon" onClick={() => void copy()} aria-label="Copy link">{copied ? <CheckIcon /> : <CopyIcon />}</Button>
                </div>
                <p className="text-muted-foreground text-sm">Works once, for about {hoursLeft} hours. Only send it to someone you trust: they still need your OK.</p>
                <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => void make(true)}>Make a new link</Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </Page>
  );
}

// ---------- add another baby screen ----------
function AddBaby() {
  return (
    <Page back="#" title="Add a baby screen">
      <div className="grid gap-5">
        <h1 className="text-2xl font-extrabold">Add a baby screen</h1>
        <Card>
          <CardContent>
            <ol className="grid gap-4">
              {[
                <>On the tablet or phone, open <strong>{location.host}</strong>.</>,
                <>Tap <strong>This is the baby’s screen</strong>, then <strong>Start</strong>.</>,
                <>Its code appears on screen. (Later, press and hold the round button in its top corner to see it again.)</>,
                <>Scan that code with this phone.</>,
              ].map((t, i) => (
                <li key={i} className="flex gap-3">
                  <span className="bg-primary text-primary-foreground grid size-7 shrink-0 place-items-center rounded-full text-sm font-extrabold">{i + 1}</span>
                  <span className="pt-0.5">{t}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
        <Button size="xl" asChild><a href="#scan"><QrCodeIcon /> Scan its code</a></Button>
      </div>
    </Page>
  );
}

// ---------- settings ----------
function Settings({ s }: { s: Session }) {
  const leave = async () => {
    try { await api.remove(s.identity.id); await forgetDevice(); location.href = '/'; } catch (e) { toast.error(errorText(e)); }
  };
  const nuke = async () => {
    try { await api.deleteFamily(); await forgetDevice(); location.href = '/'; } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Page back="#" title="Settings">
      <div className="grid gap-6">
        <Card className="py-2">
          <CardHeader className="pt-3"><CardTitle>Family devices</CardTitle></CardHeader>
          <CardContent className="divide-y px-0">
            {s.devices.map((d) => <DeviceRow key={d.id} s={s} d={d} />)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Privacy and security</CardTitle></CardHeader>
          <CardContent>
            <ul className="text-muted-foreground grid list-disc gap-2 pl-5">
              <li>Video, sound, photos and controls travel directly between your devices, encrypted end to end.</li>
              <li>Each device has its own key that never leaves it. A new device needs a family device to approve it.</li>
              <li>Our server only passes connection messages between your devices. It stores device names and public keys, nothing else.</li>
              <li>Nothing is recorded. Photos you take stay on your phone.</li>
            </ul>
          </CardContent>
        </Card>

        <Card className="border-destructive/40">
          <CardHeader><CardTitle>Leave</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Confirm title="Remove this device?" body="It will stop being able to watch. You can connect it again later by scanning the baby screen." action="Remove" onConfirm={leave}>
              <Button variant="outline">Remove this device</Button>
            </Confirm>
            <Confirm title="Delete your family?" body="Every device is disconnected and everything our server holds for your family is deleted. This can’t be undone." action="Delete everything" onConfirm={nuke}>
              <Button variant="destructive"><Trash2Icon /> Delete family and all data</Button>
            </Confirm>
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}

function Confirm({ title, body, action, onConfirm, children }: { title: string; body: string; action: string; onConfirm: () => void | Promise<void>; children: React.ReactNode }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => void onConfirm()}>{action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DeviceRow({ s, d }: { s: Session; d: FamilyDevice }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(d.name);
  const isMe = d.id === s.identity.id;
  const online = isMe || s.online.has(d.id);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.rename(d.id, name.trim()); await s.refresh(); setEditing(false); } catch (ex) { toast.error(errorText(ex)); }
  };
  const remove = async () => {
    try { await api.remove(d.id); await s.refresh(); toast(`${d.name} removed.`); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-3">
      {d.role === 'baby' ? <TabletIcon className="text-muted-foreground size-5" /> : <SmartphoneIcon className="text-muted-foreground size-5" />}
      {editing ? (
        <form onSubmit={save} className="flex flex-1 gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="New name" autoFocus />
          <Button type="submit">Save</Button>
        </form>
      ) : (
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold">{d.name}{isMe && <span className="text-muted-foreground font-medium"> · this device</span>}</div>
          <div className="text-muted-foreground text-sm">
            {d.role === 'baby' ? 'Baby screen' : 'Parent'} · {!d.trusted ? 'not verified' : online ? 'online' : `last seen ${timeAgo(d.lastSeen)}`}
          </div>
        </div>
      )}
      {!editing && (
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}><PencilIcon /> Rename</Button>
          {!isMe && (
            <Confirm title={`Remove ${d.name}?`} body="It is disconnected at once and can’t watch or be watched until it is connected again." action="Remove" onConfirm={remove}>
              <Button variant="ghost" size="sm" className="text-destructive"><Trash2Icon /> Remove</Button>
            </Confirm>
          )}
        </div>
      )}
    </div>
  );
}
