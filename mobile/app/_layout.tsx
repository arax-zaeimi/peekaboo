import '../src/platform';
import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { start, useAuth } from '../src/auth';
import { useT } from '../src/i18n';
import { Button, Loading, Screen } from '../src/ui';

export default function RootLayout() {
  const t = useT();
  const { status, role } = useAuth();
  useEffect(() => { void start(); }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {status === 'loading' ? <Loading /> : status === 'offline' ? (
        <Screen>
          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 24, fontWeight: '800' }}>{t.notices.offlineTitle}</Text>
            <Text style={{ fontSize: 16 }}>{t.notices.offlineBody}</Text>
          </View>
          <Button title={t.notices.tryAgain} onPress={() => void start()} />
        </Screen>
      ) : (
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={status === 'in' && role === 'parent'}><Stack.Screen name="(app)" /></Stack.Protected>
          <Stack.Protected guard={status === 'in' && role === 'baby'}><Stack.Screen name="(baby)" /></Stack.Protected>
          <Stack.Protected guard={status === 'out'}><Stack.Screen name="(auth)" /></Stack.Protected>
        </Stack>
      )}
    </SafeAreaProvider>
  );
}
