import { Redirect, Stack } from 'expo-router';
import { useCarActive } from '../../src/car-runtime';
import { SessionProvider } from '../../src/session';

export default function AppLayout() {
  // Car mode keeps running when the app is closed: opening the app again goes back to it.
  if (useCarActive()) return <Redirect href="/car" />;
  return (
    <SessionProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </SessionProvider>
  );
}
