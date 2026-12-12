// Monitor: baby screens, approvals, shared live views for guests, and adding devices.
import {
  CarIcon, CheckIcon, CopyIcon, EyeIcon, LinkIcon, QrCodeIcon, ScanLineIcon, Share2Icon, ShieldAlertIcon, TabletIcon, TimerIcon,
  Trash2Icon, UserPlusIcon, XIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { statements, sign } from '../../shared/crypto';
import { GUEST_PERMISSIONS, type GuestMinutes, type GuestPermission, type ShareInfo } from '../../shared/protocol';
import { Confirm, Empty, Field, PageTitle, SectionTitle, Segmented } from '@/components/kit';
import { QrCode } from '@/components/qr-code';
import { toast } from '@/components/toaster';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { clock, digits, Rich, t as msg, timeAgo, useT } from '@/i18n';
import { api } from '@/lib/api';
import { errorText } from '@/lib/device';
import { useNow } from '@/lib/hooks';
import {
  approveClaim, createGuestLink, createInvite, denyClaim, inviteCode, reviewClaims, type ClaimReview, type FamilyDevice, type GuestLink,
} from '@/lib/identity';
import { prefs } from '@/lib/prefs';
import type { Session } from '@/lib/session';
import { cn } from '@/lib/utils';

// ---------- approvals ----------
/**
 * Devices that used one of this device's codes. Verified claims from codes made to be
 * approved straight away (adding a baby screen) are approved here; the rest wait for a tap.
 */
export function useApprovals(s: Session): ClaimReview[] {
  const [list, setList] = useState<ClaimReview[]>([]);
  useEffect(() => {
    let dead = false;
    const run = async () => {
      const all = await reviewClaims().catch(() => []);
      for (const r of all.filter((x) => x.verified && x.auto)) {
        await approveClaim(s.identity, s.familyId, r.claim).then(() => toast.success(msg().approvals.connected(r.claim.device.name))).catch(() => {});
      }
      if (!dead) setList(all.filter((x) => !(x.verified && x.auto)));
    };
    void run();
    const off = s.sig.on((m) => {
      if (m.t === 'invite-claimed' || m.t === 'devices-changed') void run();
      if ((m.t === 'invite-claimed' || m.t === 'new-sign-in') && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(msg().brand, { body: msg().approvals.notification, tag: 'peekaboo-invite' });
      }
    });
    return () => { dead = true; off(); };
  }, [s]);
  return list;
}

/** Parent devices signed in to an account that this device doesn't vouch for yet. */
export function newSignIns(s: Session): FamilyDevice[] {
  return s.devices.filter((d) => d.role === 'parent' && d.approved && !d.trusted && d.id !== s.identity.id && !!d.accountName);
}

export function Approvals({ list, s }: { list: ClaimReview[]; s: Session }) {
  const fresh = newSignIns(s);
  if (!list.length && !fresh.length) return null;
  return (
    <div className="grid gap-3">
      {fresh.map((d) => <SignInCard key={d.id} d={d} s={s} />)}
      {list.map((r) => <ApprovalCard key={r.claim.device.id} r={r} s={s} />)}
    </div>
  );
}

function SignInCard({ d, s }: { d: FamilyDevice; s: Session }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const allow = async () => {
    setBusy(true);
    try {
      await api.endorse(d.id, await sign(s.identity.privateKey, statements.endorse(s.familyId, d.id, d.pub, d.role)));
      toast.success(msg().approvals.connected(d.name));
      await s.refresh();
    } catch (e) { toast.error(errorText(e)); setBusy(false); }
  };
  const deny = async () => {
    setBusy(true);
    try { await api.signOutDevice(d.id); toast(msg().hub.monitor.notMeDone); await s.refresh(); }
    catch (e) { toast.error(errorText(e)); setBusy(false); }
  };
  return (
    <Alert variant="info">
      <UserPlusIcon />
      <AlertTitle>{t.hub.monitor.newSignIn(d.accountName ?? d.name, d.agent ?? d.name)}</AlertTitle>
      <AlertDescription>
        <p>{t.hub.monitor.newSignInBody}</p>
        <div className="mt-2 flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => void allow()}><CheckIcon /> {t.hub.monitor.allow}</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void deny()}>{t.hub.monitor.notMe}</Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}

function ApprovalCard({ r, s }: { r: ClaimReview; s: Session }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const d = r.claim.device;
  const allow = async () => {
    setBusy(true);
    try { await approveClaim(s.identity, s.familyId, r.claim); toast.success(msg().approvals.connected(d.name)); await s.refresh(); }
    catch (e) { toast.error(errorText(e)); setBusy(false); }
  };
  const deny = async () => {
    setBusy(true);
    try { await denyClaim(r.claim); toast(msg().approvals.removed); await s.refresh(); }
    catch (e) { toast.error(errorText(e)); setBusy(false); }
  };
  return (
    <Alert variant={r.verified ? 'info' : 'warning'}>
      <UserPlusIcon />
      <AlertTitle>{r.verified ? t.approvals.wantsJoin(d.name, d.role === 'baby') : t.approvals.unverified(d.name)}</AlertTitle>
      <AlertDescription>
        <p>{r.verified ? t.approvals.verifiedBody : t.approvals.unverifiedBody}</p>
        <div className="mt-2 flex gap-2">
          {r.verified && <Button size="sm" disabled={busy} onClick={() => void allow()}><CheckIcon /> {t.approvals.allow}</Button>}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void deny()}>{t.approvals.notMine}</Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}

/**
 * True when no family device has vouched for this one yet and it wasn't the first in the
 * family, so baby screens may not show it video until it's confirmed.
 */
export function unconfirmed(s: Session): boolean {
  const me = s.device(s.identity.id);
  if (!me || me.endorsements.length) return false;
  return s.devices.some((d) => d.role !== 'guest' && d.id !== me.id && d.createdAt < me.createdAt);
}

// ---------- the monitor page ----------
export function Monitor({ s, approvals }: { s: Session; approvals: ClaimReview[] }) {
  const t = useT();
  const babies = s.devices.filter((d) => d.role === 'baby');
  const [sharing, setSharing] = useState(false);
  return (
    <div className="grid gap-6">
      <PageTitle title={t.hub.monitor.title} action={babies.length > 0 && <Button variant="outline" onClick={() => setSharing(true)}><Share2Icon /> <span className="max-sm:hidden">{t.hub.monitor.share}</span></Button>} />
      <Approvals list={approvals} s={s} />

      {unconfirmed(s) && (
        <Alert variant="warning">
          <ShieldAlertIcon />
          <AlertTitle>{t.hub.monitor.untrustedTitle}</AlertTitle>
          <AlertDescription>
            <p>{t.hub.monitor.untrustedBody}</p>
            <Button size="sm" className="mt-2" asChild><a href="#scan"><ScanLineIcon /> {t.hub.monitor.scan}</a></Button>
          </AlertDescription>
        </Alert>
      )}

      <section className="grid gap-3">
        <SectionTitle action={babies.length > 0 && <Button size="sm" variant="ghost" asChild><a href="#add-screen"><TabletIcon /> {t.hub.monitor.addScreen}</a></Button>}>{t.hub.monitor.screens}</SectionTitle>
        {babies.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {babies.map((d) => <ScreenCard key={d.id} s={s} d={d} online={s.online.has(d.id)} />)}
          </div>
        ) : (
          <Empty icon={<TabletIcon />} title={t.hub.monitor.addScreen} body={t.hub.monitor.addScreenBody}
            action={<Button asChild><a href="#add-screen"><QrCodeIcon /> {t.hub.monitor.addScreen}</a></Button>} />
        )}
      </section>

      {babies.length > 0 && <Shares s={s} onNew={() => setSharing(true)} />}

      <section className="bg-card shadow-soft flex flex-wrap items-center gap-4 rounded-2xl border p-5">
        <span className="bg-secondary text-secondary-foreground grid size-11 place-items-center rounded-xl"><UserPlusIcon className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">{t.hub.settings.invite}</h2>
          <p className="text-muted-foreground text-sm">{t.home.together}</p>
        </div>
        <Button variant="outline" asChild><a href="#invite">{t.home.invite}</a></Button>
      </section>

      <section className="bg-card shadow-soft flex flex-wrap items-center gap-4 rounded-2xl border p-5">
        <span className="bg-secondary text-secondary-foreground grid size-11 place-items-center rounded-xl"><CarIcon className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">{t.car.title}</h2>
          <p className="text-muted-foreground text-sm">{t.car.entryHint}</p>
        </div>
        <Button variant="outline" asChild><a href="/car">{t.car.open}</a></Button>
      </section>

      <ShareDialog s={s} open={sharing} onClose={() => setSharing(false)} />
    </div>
  );
}

function ScreenCard({ s, d, online }: { s: Session; d: FamilyDevice; online: boolean }) {
  const t = useT();
  const live = online && d.trusted;
  // An old or replaced baby screen can be removed here, without digging through Settings.
  const remove = async () => {
    try { await api.remove(d.id); await s.refresh(); toast(msg().settings.removed(d.name)); }
    catch (e) { toast.error(errorText(e)); }
  };
  return (
    <div className="bg-card shadow-soft overflow-hidden rounded-2xl border">
      <div className="relative grid aspect-[16/9] place-items-center bg-[oklch(0.22_0.04_275)] text-white">
        <TabletIcon className="size-10 opacity-40" />
        <span className={cn('absolute start-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold', live ? 'bg-success text-white' : 'bg-white/15 text-white/80')}>
          {live && <span className="live-dot size-1.5 rounded-full bg-white" />}{live ? t.hub.monitor.on : t.hub.monitor.off}
        </span>
      </div>
      <div className="grid gap-3 p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-bold">{d.name}</h3>
            <p className="text-muted-foreground text-sm">{!d.trusted ? t.home.waitingApproval : online ? t.home.onNow : t.hub.monitor.lastSeen(timeAgo(d.lastSeen))}</p>
          </div>
          <Confirm title={t.hub.settings.removeTitle(d.name)} body={t.hub.settings.removeBody} action={t.hub.settings.remove} onConfirm={remove}>
            <Button variant="ghost" size="sm" className="text-destructive -me-2"><Trash2Icon /> {t.hub.settings.remove}</Button>
          </Confirm>
        </div>
        <Button size="lg" asChild={live} disabled={!live}>
          {live ? <a href={`#watch/${d.id}`}><EyeIcon /> {t.hub.monitor.watch}</a> : <span>{t.hub.monitor.turnOn}</span>}
        </Button>
      </div>
    </div>
  );
}

// ---------- guest links ----------
function Shares({ s, onNew }: { s: Session; onNew: () => void }) {
  const t = useT();
  const now = useNow(1000);
  const [shares, setShares] = useState<ShareInfo[] | null>(null);
  useEffect(() => {
    let dead = false;
    const load = () => api.shares().then((r) => { if (!dead) setShares(r.shares); }).catch(() => {});
    void load();
    const off = s.sig.on((m) => { if (m.t === 'devices-changed') void load(); });
    return () => { dead = true; off(); };
  }, [s]);
  const end = async (id: string) => {
    try { await api.revokeShare(id); toast(msg().hub.monitor.ended); setShares((x) => x?.filter((y) => y.deviceId !== id) ?? null); }
    catch (e) { toast.error(errorText(e)); }
  };
  const live = (shares ?? []).filter((x) => x.expiresAt > now);
  return (
    <section className="grid gap-3">
      <SectionTitle action={<Button size="sm" variant="ghost" onClick={onNew}><LinkIcon /> {t.hub.monitor.share}</Button>}>{t.hub.monitor.links}</SectionTitle>
      {live.length ? (
        <ul className="bg-card shadow-soft divide-y rounded-2xl border">
          {live.map((x) => (
            <li key={x.deviceId} className="flex items-center gap-3 px-4 py-3">
              <span className="bg-secondary text-secondary-foreground grid size-9 place-items-center rounded-lg"><TimerIcon className="size-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{x.label}</span>
                <span className="text-muted-foreground tnum block text-xs">
                  {t.hub.monitor.endsIn(clock((x.expiresAt - now) / 1000))} · {x.allow.length ? x.allow.map((k) => t.hub.monitor.permShort[k]).join(t.watch.listJoin) : t.hub.monitor.watchOnly}{s.online.has(x.deviceId) ? ` · ${t.home.online}` : ''}
                </span>
              </span>
              <Confirm title={t.hub.monitor.end} body={x.label} action={t.hub.monitor.end} onConfirm={() => end(x.deviceId)}>
                <Button size="sm" variant="ghost" className="text-destructive"><XIcon /> {t.hub.monitor.end}</Button>
              </Confirm>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted-foreground text-sm">{t.hub.monitor.noLinks}</p>}
    </section>
  );
}

const MINUTES: GuestMinutes[] = [15, 60, 480, 1440];

function ShareDialog({ s, open, onClose }: { s: Session; open: boolean; onClose: () => void }) {
  const t = useT();
  const screens = s.devices.filter((d) => d.role === 'baby' && d.trusted);
  const [label, setLabel] = useState('');
  const [minutes, setMinutes] = useState<GuestMinutes>(s.me.settings?.guestMinutes ?? 60);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [allow, setAllow] = useState<Set<GuestPermission>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [link, setLink] = useState<GuestLink | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!open) return;
    setLink(null); setErr(''); setLabel(''); setCopied(false); setAllow(new Set());
    setPicked(new Set(screens.map((d) => d.id)));
    setMinutes(s.me.settings?.guestMinutes ?? 60);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!picked.size) { setErr(t.hub.monitor.needScreen); return; }
    setBusy(true);
    setErr('');
    try { setLink(await createGuestLink(s.identity, s.familyId, s.devices, [...picked], label.trim(), minutes, [...allow])); }
    catch (ex) { setErr(errorText(ex)); }
    setBusy(false);
  };
  const share = async () => {
    if (!link) return;
    if (navigator.share) {
      try { await navigator.share({ title: t.brand, text: t.hub.monitor.shareText(label.trim()), url: link.url }); return; }
      catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    await copy();
  };
  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link.url); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { toast.error(msg().invite.copyFailed); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setLink(null); onClose(); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{link ? t.hub.monitor.ready : t.hub.monitor.shareTitle}</DialogTitle>
          <DialogDescription>{link ? t.hub.monitor.readyBody : t.hub.monitor.shareIntro}</DialogDescription>
        </DialogHeader>
        {link ? (
          <div className="grid gap-4">
            <QrCode text={link.url} size={200} className="mx-auto w-[200px]" />
            <Button size="lg" onClick={() => void share()}><Share2Icon /> {t.hub.monitor.send}</Button>
            <Button variant="outline" onClick={() => void copy()}>{copied ? <CheckIcon /> : <CopyIcon />} {t.hub.monitor.copy}</Button>
          </div>
        ) : (
          <form onSubmit={create} className="grid gap-5">
            <Field label={t.hub.monitor.who} htmlFor="who">
              <Input id="who" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t.hub.monitor.whoPlaceholder} maxLength={40} required autoComplete="off" />
            </Field>
            <Field label={t.hub.monitor.howLong}>
              <Segmented label={t.hub.monitor.howLong} value={minutes} onChange={setMinutes} options={MINUTES.map((m) => ({ value: m, label: digits(t.hub.monitor.minutes[m]!) }))} />
            </Field>
            {screens.length > 1 && (
              <Field label={t.hub.monitor.which}>
                <div className="grid gap-2">
                  {screens.map((d) => (
                    <label key={d.id} className="flex items-center gap-3 font-semibold">
                      <Checkbox checked={picked.has(d.id)} onCheckedChange={(v) => setPicked((p) => { const n = new Set(p); if (v === true) n.add(d.id); else n.delete(d.id); return n; })} />
                      {d.name}
                    </label>
                  ))}
                </div>
              </Field>
            )}
            <Field label={t.hub.monitor.canDo}>
              <div className="grid gap-3">
                {GUEST_PERMISSIONS.map((k) => (
                  <label key={k} className="flex items-center gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{t.hub.monitor.perm[k]!.title}</span>
                      <span className="text-muted-foreground block text-xs">{t.hub.monitor.perm[k]!.body}</span>
                    </span>
                    <Switch checked={allow.has(k)} onCheckedChange={(v) => setAllow((a) => { const n = new Set(a); if (v) n.add(k); else n.delete(k); return n; })} />
                  </label>
                ))}
                {!allow.size && <p className="text-muted-foreground text-xs">{t.hub.monitor.canDoNone}</p>}
              </div>
            </Field>
            {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
            <Button size="xl" type="submit" disabled={busy || !screens.length}>{busy ? t.hub.monitor.creating : t.hub.monitor.create}</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------- invite another parent ----------
interface LinkInvite { code: string; lookupId: string; expiresAt: number }

export function InviteParent({ s, approvals }: { s: Session; approvals: ClaimReview[] }) {
  const t = useT();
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
      try { await navigator.share({ title: t.brand, text: t.invite.shareText, url }); return; }
      catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    await copy();
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { toast.error(msg().invite.copyFailed); }
  };
  const hoursLeft = inv ? Math.max(0, Math.round((inv.expiresAt - now) / 3600_000)) : 0;

  return (
    <div className="grid gap-5">
      <Approvals list={approvals} s={s} />
      <PageTitle title={t.invite.heading} sub={t.invite.intro} />
      {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
      {inv && (
        <div className="bg-card shadow-soft grid gap-5 rounded-2xl border p-5 sm:grid-cols-[220px_1fr] sm:items-center">
          <QrCode text={url} size={220} className="mx-auto w-[220px]" />
          <div className="grid gap-3">
            <Button size="lg" onClick={() => void share()}><Share2Icon /> {t.invite.send}</Button>
            <div className="flex gap-2">
              <Input readOnly value={url} dir="ltr" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label={t.invite.linkAria} />
              <Button variant="outline" size="icon" className="size-12" onClick={() => void copy()} aria-label={t.invite.copy}>{copied ? <CheckIcon /> : <CopyIcon />}</Button>
            </div>
            <p className="text-muted-foreground text-sm">{t.invite.works(hoursLeft)}</p>
            <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => void make(true)}>{t.invite.newLink}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- add another baby screen ----------
export function AddScreen() {
  const t = useT();
  return (
    <div className="grid gap-5">
      <PageTitle title={t.addBaby.title} sub={t.hub.monitor.addScreenBody} />
      <ol className="bg-card shadow-soft grid gap-4 rounded-2xl border p-5">
        {t.addBaby.steps(location.host).map((step, i) => (
          <li key={i} className="flex gap-3">
            <span className="bg-primary text-primary-foreground grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold">{digits(i + 1)}</span>
            <span className="pt-0.5"><Rich text={step} /></span>
          </li>
        ))}
      </ol>
      <Button size="xl" asChild><a href="#scan"><QrCodeIcon /> {t.addBaby.scan}</a></Button>
    </div>
  );
}
