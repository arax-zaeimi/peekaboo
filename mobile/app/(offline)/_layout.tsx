import { Stack } from 'expo-router';
import { useCarGate } from '../../src/car-gate';

export default function OfflineLayout() {
  if (useCarGate()) return null;
  return <Stack screenOptions={{ headerShown: false }} />;
}
