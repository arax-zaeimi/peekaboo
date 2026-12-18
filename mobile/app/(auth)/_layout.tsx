import { Stack } from 'expo-router';
import { useCarGate } from '../../src/car-gate';

export default function AuthLayout() {
  if (useCarGate()) return null;
  return <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }} />;
}
