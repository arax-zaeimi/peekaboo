import {
  CheckIcon, CopyIcon, EyeIcon, LockIcon, PencilIcon, PlusIcon, QrCodeIcon, ScanLineIcon, SettingsIcon, Share2Icon,
  SmartphoneIcon, TabletIcon, Trash2Icon, UserPlusIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LanguageSwitch } from '@/components/language';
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
import { Rich, t as msg, useT } from '@/i18n';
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
  const t = useT();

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
  if (hash === 'scan') return <Page back="#add-baby" title={t.addBaby.scanTitle}><Connect me={s.me} session={s} /></Page>;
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
        await approveClaim(s.identity, s.familyId, r.claim).then(() => toast.success(msg().approvals.connected(r.claim.device.name))).catch(() => {});
      }
      if (!dead) setList(all.filter((x) => !(x.verified && x.auto)));
    };
    void run();
    const off = s.sig.on((m) => {
      if (m.t === 'invite-claimed' || m.t === 'devices-changed') void run();
      if (m.t === 'invite-claimed' && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(msg().brand, { body: msg().approvals.notification, tag: 'peekaboo-invite' });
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

// ---------- home ----------
function Home({ s, approvals }: { s: Session; approvals: ClaimReview[] }) {
  const t = useT();
  const babies = s.devices.filter((d) => d.role === 'baby');
  const parents = s.devices.filter((d) => d.role === 'parent');
  return (
    <Page right={<Button variant="ghost" size="icon" asChild aria-label={t.home.settings}><a href="#settings"><SettingsIcon /></a></Button>}>
      <div className="grid gap-6">
        {!s.sig.up && <p className="bg-warning/15 rounded-lg px-4 py-2 text-center text-sm font-bold">{t.home.reconnecting}</p>}
        <Approvals list={approvals} s={s} />

        <section className="grid gap-3">
          <h2 className="text-xl font-extrabold">{t.home.babyScreens}</h2>
          {babies.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {babies.map((d) => <BabyCard key={d.id} d={d} online={s.online.has(d.id)} />)}
            </div>
          ) : (
            <Card>
              <CardContent className="grid justify-items-center gap-3 py-4 text-center">
                <span className="bg-secondary grid size-14 place-items-center rounded-2xl"><TabletIcon className="size-7" /></span>
                <h3 className="text-lg font-extrabold">{t.home.connectTitle}</h3>
                <p className="text-muted-foreground max-w-sm"><Rich text={t.home.connectBody} /></p>
                <Button asChild><a href="#scan"><ScanLineIcon /> {t.home.scanIt}</a></Button>
              </CardContent>
            </Card>
          )}
        </section>

        <section className="grid gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold">{t.home.family}</h2>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" asChild><a href="#add-baby"><PlusIcon /> {t.home.addBaby}</a></Button>
              <Button size="sm" asChild><a href="#invite"><UserPlusIcon /> {t.home.invite}</a></Button>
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
                    <span className="flex-1 font-bold">{d.name}{me && <span className="text-muted-foreground font-medium"> · {t.common.thisDevice}</span>}</span>
                    <span className={cn('size-2.5 rounded-full', on ? 'bg-success' : 'bg-muted-foreground/40')} title={on ? t.home.online : t.home.lastSeen(timeAgo(d.lastSeen))} />
                  </div>
                );
              })}
            </CardContent>
          </Card>
          <p className="text-muted-foreground text-sm">{t.home.together}</p>
        </section>

        <p className="text-muted-foreground flex items-start justify-center gap-2 text-center text-sm">
          <LockIcon className="mt-0.5 size-4 shrink-0" /> {t.home.privacy}
        </p>
      </div>
    </Page>
  );
}

function BabyCard({ d, online }: { d: FamilyDevice; online: boolean }) {
  const t = useT();
  const live = online && d.trusted;
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><TabletIcon className="size-5" /> {d.name}</CardTitle>
        <CardDescription>{!d.trusted ? t.home.waitingApproval : online ? t.home.onNow : t.home.offSince(timeAgo(d.lastSeen))}</CardDescription>
        <CardAction>{live ? <Badge variant="success"><span className="live-dot bg-success size-1.5 rounded-full" /> {t.home.on}</Badge> : <Badge variant="secondary">{t.home.off}</Badge>}</CardAction>
      </CardHeader>
      <CardContent>
        <Button className="w-full" size="lg" asChild={live} disabled={!live}>
          {live ? <a href={`#watch/${d.id}`}><EyeIcon /> {t.home.watch}</a> : <span>{t.home.turnOn}</span>}
        </Button>
      </CardContent>
    </Card>
  );
}

// ---------- invite another parent ----------
interface LinkInvite { code: string; lookupId: string; expiresAt: number }

function InviteParent({ s, approvals }: { s: Session; approvals: ClaimReview[] }) {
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
    <Page back="#" title={t.invite.title}>
      <div className="grid gap-5">
        <Approvals list={approvals} s={s} />
        <div>
          <h1 className="text-2xl font-extrabold">{t.invite.heading}</h1>
          <p className="text-muted-foreground mt-1">{t.invite.intro}</p>
        </div>
        {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
        {inv && (
          <Card>
            <CardContent className="grid gap-5 sm:grid-cols-[220px_1fr] sm:items-center">
              <QrCode text={url} size={220} className="mx-auto w-[220px]" />
              <div className="grid gap-3">
                <Button size="lg" onClick={() => void share()}><Share2Icon /> {t.invite.send}</Button>
                <div className="flex gap-2">
                  <Input readOnly value={url} dir="ltr" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label={t.invite.linkAria} />
                  <Button variant="outline" size="icon" onClick={() => void copy()} aria-label={t.invite.copy}>{copied ? <CheckIcon /> : <CopyIcon />}</Button>
                </div>
                <p className="text-muted-foreground text-sm">{t.invite.works(hoursLeft)}</p>
                <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => void make(true)}>{t.invite.newLink}</Button>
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
  const t = useT();
  return (
    <Page back="#" title={t.addBaby.title}>
      <div className="grid gap-5">
        <h1 className="text-2xl font-extrabold">{t.addBaby.title}</h1>
        <Card>
          <CardContent>
            <ol className="grid gap-4">
              {t.addBaby.steps(location.host).map((step, i) => (
                <li key={i} className="flex gap-3">
                  <span className="bg-primary text-primary-foreground grid size-7 shrink-0 place-items-center rounded-full text-sm font-extrabold">{i + 1}</span>
                  <span className="pt-0.5"><Rich text={step} /></span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
        <Button size="xl" asChild><a href="#scan"><QrCodeIcon /> {t.addBaby.scan}</a></Button>
      </div>
    </Page>
  );
}

// ---------- settings ----------
function Settings({ s }: { s: Session }) {
  const t = useT();
  const leave = async () => {
    try { await api.remove(s.identity.id); await forgetDevice(); location.href = '/'; } catch (e) { toast.error(errorText(e)); }
  };
  const nuke = async () => {
    try { await api.deleteFamily(); await forgetDevice(); location.href = '/'; } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Page back="#" title={t.settings.title}>
      <div className="grid gap-6">
        <Card>
          <CardHeader><CardTitle>{t.language.label}</CardTitle></CardHeader>
          <CardContent><LanguageSwitch /></CardContent>
        </Card>

        <Card className="py-2">
          <CardHeader className="pt-3"><CardTitle>{t.settings.devices}</CardTitle></CardHeader>
          <CardContent className="divide-y px-0">
            {s.devices.map((d) => <DeviceRow key={d.id} s={s} d={d} />)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t.settings.privacyTitle}</CardTitle></CardHeader>
          <CardContent>
            <ul className="text-muted-foreground grid list-disc gap-2 ps-5">
              {t.settings.privacy.map((p) => <li key={p}>{p}</li>)}
            </ul>
          </CardContent>
        </Card>

        <Card className="border-destructive/40">
          <CardHeader><CardTitle>{t.settings.leave}</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Confirm title={t.settings.removeMeTitle} body={t.settings.removeMeBody} action={t.common.remove} onConfirm={leave}>
              <Button variant="outline">{t.settings.removeMeButton}</Button>
            </Confirm>
            <Confirm title={t.settings.deleteTitle} body={t.settings.deleteBody} action={t.settings.deleteAction} onConfirm={nuke}>
              <Button variant="destructive"><Trash2Icon /> {t.settings.deleteButton}</Button>
            </Confirm>
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}

function Confirm({ title, body, action, onConfirm, children }: { title: string; body: string; action: string; onConfirm: () => void | Promise<void>; children: React.ReactNode }) {
  const t = useT();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => void onConfirm()}>{action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DeviceRow({ s, d }: { s: Session; d: FamilyDevice }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(d.name);
  const isMe = d.id === s.identity.id;
  const online = isMe || s.online.has(d.id);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.rename(d.id, name.trim()); await s.refresh(); setEditing(false); } catch (ex) { toast.error(errorText(ex)); }
  };
  const remove = async () => {
    try { await api.remove(d.id); await s.refresh(); toast(msg().settings.removed(d.name)); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-3">
      {d.role === 'baby' ? <TabletIcon className="text-muted-foreground size-5" /> : <SmartphoneIcon className="text-muted-foreground size-5" />}
      {editing ? (
        <form onSubmit={save} className="flex flex-1 gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label={t.common.newName} autoFocus />
          <Button type="submit">{t.common.save}</Button>
        </form>
      ) : (
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold">{d.name}{isMe && <span className="text-muted-foreground font-medium"> · {t.common.thisDevice}</span>}</div>
          <div className="text-muted-foreground text-sm">
            {d.role === 'baby' ? t.settings.roleBaby : t.settings.roleParent} · {!d.trusted ? t.settings.notVerified : online ? t.settings.online : t.settings.lastSeen(timeAgo(d.lastSeen))}
          </div>
        </div>
      )}
      {!editing && (
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}><PencilIcon /> {t.common.rename}</Button>
          {!isMe && (
            <Confirm title={t.settings.removeTitle(d.name)} body={t.settings.removeBody} action={t.common.remove} onConfirm={remove}>
              <Button variant="ghost" size="sm" className="text-destructive"><Trash2Icon /> {t.common.remove}</Button>
            </Confirm>
          )}
        </div>
      )}
    </div>
  );
}
