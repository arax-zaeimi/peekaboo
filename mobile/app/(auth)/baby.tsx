import { finish } from '../../src/auth';
import { MemberForm } from '../../src/member-form';
import { useT } from '../../src/i18n';
import { Screen } from '../../src/ui';

/** The first baby or pet: needed once, when an account has no family yet. */
export default function Baby() {
  const t = useT();
  const a = t.hub.auth;
  return (
    <Screen>
      <MemberForm headings submitLabel={a.start} onSubmit={(baby) => finish(t, baby)} />
    </Screen>
  );
}
