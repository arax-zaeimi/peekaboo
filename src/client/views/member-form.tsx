// The profile form for a baby or a pet: used for the first one, for adding another, and for editing.
import { BabyIcon, PawPrintIcon } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { PROVINCES, type BabyProfile, type Kind, type Province, type Sex } from '../../shared/care';
import { PROVINCE_NAMES } from '../../shared/care-content';
import { SPECIES, type Contact, type Species } from '../../shared/pets';
import { Chip } from '@/components/form-fields';
import { Field, Segmented } from '@/components/kit';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { useLang, useT } from '@/i18n';
import { errorText } from '@/lib/device';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

type Submit = (p: BabyProfile) => Promise<void>;

/** The error and the submit button every profile form ends with. */
function useSubmit(build: () => BabyProfile, onSubmit: Submit) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try { await onSubmit(build()); } catch (ex) { setErr(errorText(ex)); }
    setBusy(false);
  };
  return { busy, err, submit };
}

/**
 * Starts with a choice between a baby and a pet (unless `initial` is given: a profile never changes kind),
 * then shows that kind's form. With `headings`, it also writes its own title, for the first screens.
 */
export function MemberForm({ initial, submitLabel, onSubmit, headings }: { initial?: BabyProfile; submitLabel: string; onSubmit: Submit; headings?: boolean }) {
  const t = useT();
  const [kind, setKind] = useState<Kind | null>(initial ? initial.kind ?? 'baby' : null);
  const head = (title: string, sub: string): ReactNode => headings && (
    <div className="grid gap-1">
      <h1 className="text-[1.75rem] leading-tight font-extrabold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">{sub}</p>
    </div>
  );

  if (kind === null) {
    return (
      <div className="grid gap-5">
        {head(t.hub.pets.kind.title, t.hub.pets.form.chooseSub)}
        <div className="grid gap-3 sm:grid-cols-2">
          {([['baby', BabyIcon, t.hub.pets.kind.baby, t.hub.pets.kind.babyHint], ['pet', PawPrintIcon, t.hub.pets.kind.pet, t.hub.pets.kind.petHint]] as const).map(([k, Icon, title, hint]) => (
            <button key={k} type="button" onClick={() => setKind(k)}
              className="bg-card shadow-soft hover:bg-accent/60 focus-visible:ring-ring/50 grid justify-items-center gap-2 rounded-2xl border p-5 text-center transition-colors outline-none focus-visible:ring-[3px]">
              <span className="bg-secondary text-secondary-foreground grid size-14 place-items-center rounded-2xl [&_svg]:size-7"><Icon /></span>
              <span className="text-lg font-bold">{title}</span>
              <span className="text-muted-foreground text-sm">{hint}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="grid gap-5">
      {kind === 'pet' ? head(t.hub.pets.form.firstTitle, t.hub.pets.form.firstSub) : head(t.hub.auth.babyTitle, t.hub.auth.babySub)}
      {kind === 'pet'
        ? <PetForm initial={initial} submitLabel={submitLabel} onSubmit={onSubmit} />
        : <BabyForm initial={initial} submitLabel={submitLabel} onSubmit={onSubmit} />}
      {!initial && <Button type="button" variant="ghost" onClick={() => setKind(null)}>{t.common.back}</Button>}
    </div>
  );
}

/** A baby's profile. */
export function BabyForm({ initial, submitLabel, onSubmit }: { initial?: BabyProfile; submitLabel: string; onSubmit: Submit }) {
  const t = useT();
  const lang = useLang();
  const [name, setName] = useState(initial?.name ?? '');
  const [birthDate, setBirthDate] = useState(initial?.birthDate ?? '');
  const [sex, setSex] = useState<Sex | 'none'>(initial ? initial.sex ?? 'none' : 'none');
  const [province, setProvince] = useState<Province | ''>(initial ? initial.province ?? '' : '');
  const { busy, err, submit } = useSubmit(() => ({ name: name.trim(), birthDate, sex: sex === 'none' ? null : sex, province: province || null }), onSubmit);
  return (
    <form onSubmit={submit} className="grid gap-5">
      <Field label={t.hub.auth.babyName} htmlFor="bname">
        <Input id="bname" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoComplete="off" />
      </Field>
      <Field label={t.hub.auth.birthDate} htmlFor="bdate">
        <Input id="bdate" type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} min="2015-01-01" max={today()} required />
      </Field>
      <Field label={t.hub.auth.sex} help={t.hub.auth.sexHelp}>
        <Segmented label={t.hub.auth.sex} value={sex} onChange={setSex} options={[
          { value: 'girl', label: t.hub.auth.girl }, { value: 'boy', label: t.hub.auth.boy }, { value: 'none', label: t.hub.auth.notSay },
        ]} />
      </Field>
      <Field label={t.hub.auth.province} htmlFor="prov" help={t.hub.auth.provinceHelp}>
        <NativeSelect id="prov" value={province} onChange={(e) => setProvince(e.target.value as Province | '')}>
          <option value="">{t.hub.auth.noProvince}</option>
          {PROVINCES.map((p) => <option key={p} value={p}>{PROVINCE_NAMES[p][lang]}</option>)}
        </NativeSelect>
      </Field>
      {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
      <Button size="xl" type="submit" disabled={busy}>{submitLabel}</Button>
    </form>
  );
}

/** A name and a phone number, either of which may be left out. A phone number alone is listed under `label`. */
const contact = (name: string, phone: string, label: string): Contact | undefined =>
  (name.trim() || phone.trim() ? { name: name.trim() || label, phone: phone.trim() || undefined } : undefined);

/** A pet's profile: the basics, then what a sitter or an emergency vet needs. */
export function PetForm({ initial, submitLabel, onSubmit }: { initial?: BabyProfile; submitLabel: string; onSubmit: Submit }) {
  const t = useT();
  const P = t.hub.pets, F = P.form;
  const info = initial?.pet;
  const [name, setName] = useState(initial?.name ?? '');
  const [species, setSpecies] = useState<Species>(info?.species ?? 'dog');
  const [breed, setBreed] = useState(info?.breed ?? '');
  const [birthDate, setBirthDate] = useState(initial?.birthDate ?? '');
  const [approx, setApprox] = useState(initial?.birthApprox ?? false);
  const [sex, setSex] = useState<Sex | 'none'>(initial ? initial.sex ?? 'none' : 'none');
  const [fixed, setFixed] = useState(info?.fixed ?? false);
  const [chip, setChip] = useState(info?.microchip ?? '');
  const [vetName, setVetName] = useState(info?.vet?.name ?? '');
  const [vetPhone, setVetPhone] = useState(info?.vet?.phone ?? '');
  const [erName, setErName] = useState(info?.emergencyVet?.name ?? '');
  const [erPhone, setErPhone] = useState(info?.emergencyVet?.phone ?? '');
  const [health, setHealth] = useState(info?.health ?? '');
  const [routine, setRoutine] = useState(info?.routine ?? '');
  const [sitter, setSitter] = useState(info?.sitter ?? '');
  const { busy, err, submit } = useSubmit(() => ({
    name: name.trim(), birthDate, sex: sex === 'none' ? null : sex, province: null, kind: 'pet', birthApprox: approx || undefined,
    pet: {
      species, breed: breed.trim() || undefined, fixed: fixed || undefined, microchip: chip.trim() || undefined,
      vet: contact(vetName, vetPhone, F.vetName), emergencyVet: contact(erName, erPhone, F.emergencyName),
      health: health.trim() || undefined, routine: routine.trim() || undefined, sitter: sitter.trim() || undefined,
    },
  }), onSubmit);
  const area = 'border-input bg-card focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-xl border px-3.5 py-3 text-base outline-none focus-visible:ring-[3px]';
  return (
    <form onSubmit={submit} className="grid gap-5">
      <Field label={F.name} htmlFor="pname"><Input id="pname" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoComplete="off" /></Field>
      <Field label={F.species}>
        <Segmented label={F.species} value={species} onChange={setSpecies} options={SPECIES.map((s) => ({ value: s, label: P.species[s]! }))} />
      </Field>
      <Field label={F.breed} htmlFor="pbreed" help={F.breedHelp}><Input id="pbreed" value={breed} onChange={(e) => setBreed(e.target.value)} maxLength={60} /></Field>
      <Field label={F.birth} htmlFor="pdate" help={approx ? F.approxHelp : undefined}>
        <Input id="pdate" type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} min="2000-01-01" max={today()} required />
        <div><Chip on={approx} onClick={() => setApprox(!approx)}>{F.approx}</Chip></div>
      </Field>
      <Field label={F.sex}>
        <Segmented label={F.sex} value={sex} onChange={setSex} options={[{ value: 'girl', label: F.female }, { value: 'boy', label: F.male }, { value: 'none', label: F.notSay }]} />
        <div><Chip on={fixed} onClick={() => setFixed(!fixed)}>{F.fixed}</Chip></div>
      </Field>
      <Field label={F.microchip} htmlFor="pchip"><Input id="pchip" value={chip} onChange={(e) => setChip(e.target.value)} maxLength={20} inputMode="numeric" /></Field>

      <div className="grid gap-1 border-t pt-5">
        <h3 className="text-lg font-bold">{F.details}</h3>
        <p className="text-muted-foreground text-sm">{F.detailsHelp}</p>
      </div>
      <div className="grid grid-cols-[1fr_9rem] gap-2">
        <Field label={F.vetName} htmlFor="pvet"><Input id="pvet" value={vetName} onChange={(e) => setVetName(e.target.value)} maxLength={60} /></Field>
        <Field label={F.phone} htmlFor="pvetp"><Input id="pvetp" type="tel" value={vetPhone} onChange={(e) => setVetPhone(e.target.value)} maxLength={30} /></Field>
      </div>
      <div className="grid grid-cols-[1fr_9rem] gap-2">
        <Field label={F.emergencyName} htmlFor="per"><Input id="per" value={erName} onChange={(e) => setErName(e.target.value)} maxLength={60} /></Field>
        <Field label={F.phone} htmlFor="perp"><Input id="perp" type="tel" value={erPhone} onChange={(e) => setErPhone(e.target.value)} maxLength={30} /></Field>
      </div>
      <Field label={F.health} htmlFor="phealth"><textarea id="phealth" className={area} rows={3} maxLength={1000} value={health} onChange={(e) => setHealth(e.target.value)} placeholder={F.healthPlaceholder} /></Field>
      <Field label={F.routine} htmlFor="proutine"><textarea id="proutine" className={area} rows={3} maxLength={1000} value={routine} onChange={(e) => setRoutine(e.target.value)} placeholder={F.routinePlaceholder} /></Field>
      <Field label={F.sitter} htmlFor="psitter"><textarea id="psitter" className={area} rows={3} maxLength={1000} value={sitter} onChange={(e) => setSitter(e.target.value)} placeholder={F.sitterPlaceholder} /></Field>

      {err && <Alert variant="destructive"><AlertDescription>{err}</AlertDescription></Alert>}
      <Button size="xl" type="submit" disabled={busy}>{submitLabel}</Button>
    </form>
  );
}
