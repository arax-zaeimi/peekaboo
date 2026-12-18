import { finish } from '../../src/auth';
import { BabyForm } from '../../src/baby-form';
import { useT } from '../../src/i18n';
import { Heading, Screen } from '../../src/ui';

/** The first baby: needed once, when an account has no family yet. */
export default function Baby() {
  const t = useT();
  const a = t.hub.auth;
  return (
    <Screen>
      <Heading title={a.babyTitle} sub={a.babySub} />
      <BabyForm submitLabel={a.start} onSubmit={(baby) => finish(t, baby)} />
    </Screen>
  );
}
