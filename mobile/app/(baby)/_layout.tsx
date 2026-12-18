import { Stack } from 'expo-router';
import { SessionProvider } from '../../src/session';

/** A phone that is the baby screen: one screen, no tabs. */
export default function BabyLayout() {
  return (
    <SessionProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </SessionProvider>
  );
}
