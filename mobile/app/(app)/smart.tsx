import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { isPet } from '../../../src/shared/care';
import { api } from '../../../src/client/lib/api';
import { useBabies } from '../../../src/client/lib/care-store';
import { errorText, useT } from '../../src/i18n';
import { InsightOffer, useFeatures } from '../../src/insights';
import { useSession } from '../../src/session';
import { Card, colors, ErrorText, Heading, LinkButton, Screen } from '../../src/ui';

/** Smart insights: off until a parent turns them on. */
export default function Smart() {
  const t = useT();
  const router = useRouter();
  const session = useSession();
  const features = useFeatures();
  const { babies } = useBabies();
  const settings = session.me.settings;
  const [error, setError] = useState('');
  const toggle = async (on: boolean) => {
    if (!settings) return;
    setError('');
    try { await api.saveSettings({ ...settings, ai: on }); await session.refresh(); } catch (e) { setError(errorText(e, t)); }
  };
  return (
    <Screen top>
      <LinkButton title={`‹ ${t.common.back}`} onPress={() => router.back()} />
      <Heading title={t.hub.settings.smart} sub={t.hub.settings.smartBody} />
      <Card>
        {settings?.ai ? (
          <>
            <View style={styles.line}>
              <Text style={styles.label}>{t.hub.settings.smartOn}</Text>
              <Switch value onValueChange={(v) => void toggle(v)} trackColor={{ true: colors.primary }} accessibilityLabel={t.hub.settings.smartOn} />
            </View>
            {features.aiProvider ? <Text style={styles.sub}>{t.hub.settings.smartProvider(features.aiProvider)}</Text> : null}
            {t.hub.insights.consent.map((c) => <Text key={c} style={styles.sub}>• {c}</Text>)}
            {babies?.some(isPet) ? <Text style={styles.sub}>• {t.hub.pets.insights.consentPets}</Text> : null}
          </>
        ) : <InsightOffer session={session} features={features} />}
        <ErrorText text={error} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  label: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.text },
  sub: { fontSize: 13, lineHeight: 19, color: colors.muted },
});
