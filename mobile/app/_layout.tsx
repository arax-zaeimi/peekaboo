import '../src/platform';
import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { start, useAuth } from '../src/auth';
import { Loading } from '../src/ui';

export default function RootLayout() {
  const { status, role } = useAuth();
  useEffect(() => { void start(); }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {status === 'loading' ? <Loading /> : (
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={status === 'in' && role === 'parent'}><Stack.Screen name="(app)" /></Stack.Protected>
          <Stack.Protected guard={status === 'in' && role === 'baby'}><Stack.Screen name="(baby)" /></Stack.Protected>
          <Stack.Protected guard={status === 'out'}><Stack.Screen name="(auth)" /></Stack.Protected>
          <Stack.Protected guard={status === 'offline'}><Stack.Screen name="(offline)" /></Stack.Protected>
          {/* Car mode needs no account and no internet. */}
          <Stack.Screen name="car" />
        </Stack>
      )}
    </SafeAreaProvider>
  );
}
