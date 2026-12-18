import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useT } from '../../../src/i18n';
import { colors } from '../../../src/ui';

const icon = (glyph: string) => () => <Text style={{ fontSize: 20 }}>{glyph}</Text>;

export default function TabsLayout() {
  const t = useT();
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted, tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border } }}>
      <Tabs.Screen name="index" options={{ title: t.hub.nav.today, tabBarIcon: icon('🏠') }} />
      <Tabs.Screen name="monitor" options={{ title: t.hub.nav.monitor, tabBarIcon: icon('📹') }} />
      <Tabs.Screen name="reports" options={{ title: t.hub.nav.reports, tabBarIcon: icon('📊') }} />
      <Tabs.Screen name="growth" options={{ title: t.hub.nav.growth, tabBarIcon: icon('📏') }} />
      <Tabs.Screen name="more" options={{ title: t.hub.nav.menu, tabBarIcon: icon('☰') }} />
    </Tabs>
  );
}
