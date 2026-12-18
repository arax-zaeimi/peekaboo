import { Stack } from 'expo-router';
import { useCarGate } from '../../src/car-gate';
import { SessionProvider } from '../../src/session';

export default function AppLayout() {
  if (useCarGate()) return null;
  return (
    <SessionProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </SessionProvider>
  );
}
