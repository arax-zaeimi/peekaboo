import { Stack } from 'expo-router';
import { useCarGate } from '../../src/car-gate';
import { SessionProvider } from '../../src/session';

/** A phone that is the baby screen: one screen, no tabs. */
export default function BabyLayout() {
  if (useCarGate()) return null;
  return (
    <SessionProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </SessionProvider>
  );
}
