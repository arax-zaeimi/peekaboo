import { Redirect, Stack } from 'expo-router';
import { useCarActive } from '../../src/car-runtime';

export default function AuthLayout() {
  if (useCarActive()) return <Redirect href="/car" />;
  return <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }} />;
}
