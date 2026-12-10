import { ArrowLeftIcon, ChevronRightIcon, LockIcon, PlayIcon, SmartphoneIcon, TabletIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { stageFor } from '../../shared/protocol';
import { LanguageSwitch } from '@/components/language';
import { Logo } from '@/components/logo';
import { Centered } from '@/components/page';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { prepareFromTap } from '@/baby/engine';
import { errorText, guessDeviceName } from '@/lib/device';
import { useT } from '@/i18n';
import { createFamily } from '@/lib/identity';
import { prefs } from '@/lib/prefs';
import { Connect } from './connect';

/** Screen-time choices in minutes (0: monitor only); labels come from the messages. */
export const SCREEN_TIME = [10, 20, 30, 60, 0] as const;

export function Welcome({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [step, setStep] = useState<'choose' | 'baby' | 'parent'>('choose');
  if (step === 'baby') return <BabySetup back={() => setStep('choose')} onDone={onDone} />;
  if (step === 'parent') return <Connect back={() => setStep('choose')} me={null} />;
  return (
    <Centered>
      <div className="flex flex-col items-center gap-3 text-center">
        <Logo className="size-20" />
        <h1 className="text-4xl font-extrabold tracking-tight">{t.brand}</h1>
        <p className="text-muted-foreground text-lg">{t.welcome.tagline}</p>
      </div>
      <div className="grid gap-3">
        <ChoiceCard
          icon={<TabletIcon />} onClick={() => setStep('baby')}
          title={t.welcome.babyTitle} text={t.welcome.babyText} primary
        />
        <ChoiceCard
          icon={<SmartphoneIcon />} onClick={() => setStep('parent')}
          title={t.welcome.parentTitle} text={t.welcome.parentText}
        />
      </div>
      <p className="text-muted-foreground flex items-start justify-center gap-2 text-center text-sm">
        <LockIcon className="mt-0.5 size-4 shrink-0" />
        {t.welcome.privacy}
      </p>
      <LanguageSwitch className="mx-auto w-full max-w-xs" />
    </Centered>
  );
}

function ChoiceCard({ icon, title, text, onClick, primary }: { icon: React.ReactNode; title: string; text: string; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button" onClick={onClick}
      className={`group flex w-full items-center gap-4 rounded-2xl border p-5 text-start shadow-sm transition-all hover:shadow-md focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none ${primary ? 'bg-primary text-primary-foreground border-transparent' : 'bg-card'}`}
    >
      <span className={`grid size-12 shrink-0 place-items-center rounded-xl [&_svg]:size-6 ${primary ? 'bg-white/20' : 'bg-secondary text-secondary-foreground'}`}>{icon}</span>
      <span className="flex-1">
        <span className="block text-lg font-extrabold">{title}</span>
        <span className={`block text-sm ${primary ? 'opacity-90' : 'text-muted-foreground'}`}>{text}</span>
      </span>
      <ChevronRightIcon className="flip-rtl size-5 opacity-60" />
    </button>
  );
}

/** Sets this device up as the baby screen and starts it. Parents connect afterwards, by scanning its code. */
function BabySetup({ back, onDone }: { back: () => void; onDone: () => void }) {
  const t = useT();
  const [name, setName] = useState(guessDeviceName('baby'));
  const [months, setMonths] = useState(prefs.get('months', 2));
  const [limit, setLimit] = useState(String(prefs.get('limit', 20)));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    prepareFromTap(); // sound and full screen are only allowed straight from a tap
    setBusy(true);
    setErr('');
    try {
      prefs.set('months', months);
      prefs.set('limit', Number(limit));
      await createFamily(name.trim() || t.device.babyFallback, 'baby');
      prefs.set('running', true);
      onDone();
    } catch (ex) {
      setErr(errorText(ex));
      setBusy(false);
    }
  };

  return (
    <Centered>
      <Button variant="ghost" size="sm" className="self-start" onClick={back}><ArrowLeftIcon className="flip-rtl" /> {t.common.back}</Button>
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">{t.babySetup.title}</h1>
        <p className="text-muted-foreground mt-2">{t.babySetup.intro}</p>
      </div>
      <form onSubmit={submit} className="grid gap-5">
        <div className="grid gap-2">
          <Label htmlFor="name">{t.babySetup.nameLabel}</Label>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" required />
          <p className="text-muted-foreground text-sm">{t.babySetup.nameHelp}</p>
        </div>
        <div className="grid gap-2">
          <Label>{t.babySetup.ageLabel} <span className="text-primary">{t.age(months)}</span></Label>
          <Slider min={0} max={36} step={1} value={[months]} onValueChange={(v) => setMonths(v[0]!)} aria-label={t.babySetup.ageAria} />
          <p className="text-muted-foreground text-sm">{t.stages[stageFor(months).id]!.note}</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="limit">{t.babySetup.screenTime}</Label>
          <NativeSelect id="limit" value={limit} onChange={(e) => setLimit(e.target.value)}>
            {SCREEN_TIME.map((v) => <option key={v} value={v}>{t.screenTime(v)}</option>)}
          </NativeSelect>
        </div>
        {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
        <Button size="xl" type="submit" disabled={busy}><PlayIcon /> {busy ? t.babySetup.starting : t.babySetup.start}</Button>
        <p className="text-muted-foreground text-center text-sm">{t.babySetup.next}</p>
      </form>
    </Centered>
  );
}
