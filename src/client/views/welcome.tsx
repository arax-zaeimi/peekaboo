import { ArrowLeftIcon, PlayIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { stageFor } from '../../shared/protocol';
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

/** Screen-time choices in minutes (0: monitor only); labels come from the messages. */
export const SCREEN_TIME = [10, 20, 30, 60, 0] as const;

/** Sets this device up as the baby screen and starts it. Parents connect afterwards, by scanning its code. */
export function BabySetup({ back, onDone }: { back: () => void; onDone: () => void }) {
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
