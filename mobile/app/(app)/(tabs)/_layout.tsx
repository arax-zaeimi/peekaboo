import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { isPet } from '../../../../src/shared/care';
import { useBabies } from '../../../../src/client/lib/care-store';
import { ApprovalsProvider, usePendingCount } from '../../../src/approvals';
import { useT } from '../../../src/i18n';
import { colors } from '../../../src/ui';

const icon = (glyph: string) => () => <Text style={{ fontSize: 20 }}>{glyph}</Text>;

export default function TabsLayout() {
  return <ApprovalsProvider><TabBar /></ApprovalsProvider>;
}

function TabBar() {
  const t = useT();
  const pending = usePendingCount();
  const { baby } = useBabies();
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted, tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border } }}>
      <Tabs.Screen name="index" options={{ title: t.hub.nav.today, tabBarIcon: icon('🏠') }} />
      <Tabs.Screen name="monitor" options={{ title: t.hub.nav.monitor, tabBarIcon: icon('📹'), tabBarBadge: pending || undefined }} />
      <Tabs.Screen name="reports" options={{ title: t.hub.nav.reports, tabBarIcon: icon('📊') }} />
      <Tabs.Screen name="growth" options={{ title: baby && isPet(baby) ? t.hub.pets.nav.growth : t.hub.nav.growth, tabBarIcon: icon('📏') }} />
      <Tabs.Screen name="more" options={{ title: t.hub.nav.menu, tabBarIcon: icon('☰') }} />
    </Tabs>
  );
}
