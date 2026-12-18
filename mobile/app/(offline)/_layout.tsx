import { Redirect, Stack } from 'expo-router';
import { useCarActive } from '../../src/car-runtime';

export default function OfflineLayout() {
  if (useCarActive()) return <Redirect href="/car" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
