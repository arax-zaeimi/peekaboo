import { Redirect, Stack } from 'expo-router';
import { useCarActive } from '../../src/car-runtime';
import { SessionProvider } from '../../src/session';

/** A phone that is the baby screen: one screen, no tabs. */
export default function BabyLayout() {
  if (useCarActive()) return <Redirect href="/car" />;
  return (
    <SessionProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </SessionProvider>
  );
}
