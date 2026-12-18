import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { deletePlan, savePlan, useBabies } from '../../../src/client/lib/care-store';
import { buildPlan, planDefaults, planFields, planFormFrom, type FormValues } from '../../../src/client/lib/pet-form';
import { planTarget } from '../../src/editing';
import { FormFields } from '../../src/fields';
import { errorText, useT } from '../../src/i18n';
import { useSubmit } from '../../src/use-submit';
import { Button, ErrorText, Heading, Loading, Screen } from '../../src/ui';

const pad = (n: number) => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** Adds repeating care for a pet, or changes or deletes one. */
export default function PlanScreen() {
  const { baby } = useBabies();
  const plan = planTarget();
  const t = useT();
  const router = useRouter();
  const L = t.hub.pets.plans;
  const { busy, error, run } = useSubmit();
  const [v, setV] = useState<FormValues>(() => (plan ? planFormFrom(plan.data) : planDefaults('med', todayStr())));
  const [missing, setMissing] = useState(false);
  if (!baby) return <Loading />;

  const change = (id: string, value: string | boolean | string[]) => {
    // Each kind of care starts from its own sensible schedule.
    if (id === 'kind' && value !== v.kind) setV({ ...planDefaults(value as 'med', String(v.start || todayStr())), name: '' });
    else setV((x) => ({ ...x, [id]: value }));
  };
  const submit = () => run(async () => {
    const data = buildPlan(v, t);
    if (!data) { setMissing(true); return; }
    setMissing(false);
    await savePlan(baby.id, data, plan?.id);
    router.back();
  });
  const remove = () => Alert.alert(L.deleteTitle, L.deleteBody, [
    { text: t.common.cancel, style: 'cancel' },
    { text: L.delete, style: 'destructive', onPress: () => void deletePlan(plan!.id).then(() => router.back()).catch((e) => Alert.alert(errorText(e, t))) },
  ]);

  return (
    <Screen top>
      <Heading title={plan ? L.edit : L.add} sub={baby.name} />
      <FormFields fields={planFields(v, t)} values={v} onChange={change} />
      <ErrorText text={missing ? t.errors.generic : error} />
      <Button title={L.save} busy={busy} onPress={submit} />
      {plan ? <Button title={L.delete} variant="outline" onPress={remove} /> : null}
      <Button title={t.common.cancel} variant="outline" onPress={() => router.back()} />
    </Screen>
  );
}
