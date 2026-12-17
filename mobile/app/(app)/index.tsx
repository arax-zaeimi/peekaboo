import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { api, ApiError } from '../../../src/client/lib/api';
import type { MeResponse } from '../../../src/shared/protocol';
import { sessionEnded, signOut } from '../../src/auth';
import { errorText, useT } from '../../src/i18n';
import { Button, colors, ErrorText, Heading, Loading, Screen } from '../../src/ui';

/** For now: proof that this phone is signed in and known to the family. The real screens come next. */
export default function Home() {
  const t = useT();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.me().then(setMe).catch((e) => {
      if (e instanceof ApiError && e.status === 401) void sessionEnded();
      else setError(errorText(e, t));
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!me && !error) return <Loading />;
  return (
    <Screen>
      <Heading title={me?.account?.name ?? t.brand} sub={me ? t.notices.thisDeviceIs(me.device.name) : undefined} />
      <ErrorText text={error} />
      {me ? <View><Text style={{ color: colors.muted }}>{me.account?.email}</Text></View> : null}
      <Button title={t.hub.settings.signOut} variant="outline" onPress={() => void signOut()} />
      <Text style={{ color: colors.muted, fontSize: 13 }}>{t.hub.settings.signOutBody}</Text>
    </Screen>
  );
}
