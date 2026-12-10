import { ArrowLeftIcon, ChevronRightIcon, LockIcon, PlayIcon, SmartphoneIcon, TabletIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ageLabel, stageFor } from '../../shared/protocol';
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
import { createFamily } from '@/lib/identity';
import { prefs } from '@/lib/prefs';
import { Connect } from './connect';

export const SCREEN_TIME = [
  ['10', '10 minutes, then a rest screen'],
  ['20', '20 minutes, then a rest screen'],
  ['30', '30 minutes, then a rest screen'],
  ['60', '1 hour, then a rest screen'],
  ['0', 'Monitor only: keep the screen dark'],
] as const;

export function Welcome({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<'choose' | 'baby' | 'parent'>('choose');
  if (step === 'baby') return <BabySetup back={() => setStep('choose')} onDone={onDone} />;
  if (step === 'parent') return <Connect back={() => setStep('choose')} me={null} />;
  return (
    <Centered>
      <div className="flex flex-col items-center gap-3 text-center">
        <Logo className="size-20" />
        <h1 className="text-4xl font-extrabold tracking-tight">Peekaboo</h1>
        <p className="text-muted-foreground text-lg">See your baby from anywhere, and give them a calm screen made for their age.</p>
      </div>
      <div className="grid gap-3">
        <ChoiceCard
          icon={<TabletIcon />} onClick={() => setStep('baby')}
          title="This is the baby’s screen" text="Start here, on the tablet or phone your baby will see." primary
        />
        <ChoiceCard
          icon={<SmartphoneIcon />} onClick={() => setStep('parent')}
          title="I’m a parent" text="Watch from this phone or computer. You’ll scan the baby screen’s code."
        />
      </div>
      <p className="text-muted-foreground flex items-start justify-center gap-2 text-center text-sm">
        <LockIcon className="mt-0.5 size-4 shrink-0" />
        Private by design. Video goes straight between your own devices, encrypted end to end.
      </p>
    </Centered>
  );
}

function ChoiceCard({ icon, title, text, onClick, primary }: { icon: React.ReactNode; title: string; text: string; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button" onClick={onClick}
      className={`group flex w-full items-center gap-4 rounded-2xl border p-5 text-left shadow-sm transition-all hover:shadow-md focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none ${primary ? 'bg-primary text-primary-foreground border-transparent' : 'bg-card'}`}
    >
      <span className={`grid size-12 shrink-0 place-items-center rounded-xl [&_svg]:size-6 ${primary ? 'bg-white/20' : 'bg-secondary text-secondary-foreground'}`}>{icon}</span>
      <span className="flex-1">
        <span className="block text-lg font-extrabold">{title}</span>
        <span className={`block text-sm ${primary ? 'opacity-90' : 'text-muted-foreground'}`}>{text}</span>
      </span>
      <ChevronRightIcon className="size-5 opacity-60 transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}

/** Sets this device up as the baby screen and starts it. Parents connect afterwards, by scanning its code. */
function BabySetup({ back, onDone }: { back: () => void; onDone: () => void }) {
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
      await createFamily(name.trim() || 'Baby screen', 'baby');
      prefs.set('running', true);
      onDone();
    } catch (ex) {
      setErr(errorText(ex));
      setBusy(false);
    }
  };

  return (
    <Centered>
      <Button variant="ghost" size="sm" className="self-start" onClick={back}><ArrowLeftIcon /> Back</Button>
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Set up the baby screen</h1>
        <p className="text-muted-foreground mt-2">Put this device where your baby can see it, front camera facing them, and plug it in.</p>
      </div>
      <form onSubmit={submit} className="grid gap-5">
        <div className="grid gap-2">
          <Label htmlFor="name">Name this screen</Label>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" required />
          <p className="text-muted-foreground text-sm">For example “Nursery” or “Mia’s room”. Only your family sees it.</p>
        </div>
        <div className="grid gap-2">
          <Label>Baby’s age: <span className="text-primary">{ageLabel(months)}</span></Label>
          <Slider min={0} max={36} step={1} value={[months]} onValueChange={(v) => setMonths(v[0]!)} aria-label="Baby’s age in months" />
          <p className="text-muted-foreground text-sm">{stageFor(months).note}</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="limit">Screen time</Label>
          <NativeSelect id="limit" value={limit} onChange={(e) => setLimit(e.target.value)}>
            {SCREEN_TIME.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </NativeSelect>
        </div>
        {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
        <Button size="xl" type="submit" disabled={busy}><PlayIcon /> {busy ? 'Starting…' : 'Start the baby screen'}</Button>
        <p className="text-muted-foreground text-center text-sm">Next, this screen shows a code. Scan it with your phone to watch.</p>
      </form>
    </Centered>
  );
}
