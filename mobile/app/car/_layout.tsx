import { Stack } from 'expo-router';

export default function CarLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }} />;
}
