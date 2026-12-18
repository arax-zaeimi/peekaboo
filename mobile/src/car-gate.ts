// Car mode keeps running when the app is closed. When the app opens again, the screens of the
// signed-in or signed-out app start as usual; this brings car mode back on top of them, and they
// wait underneath (no family connection is opened for them) until car mode is stopped.
import { useRouter, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { useCarActive } from './car-runtime';

/** True while car mode runs: the caller shows nothing then. Call it first in the layout of each group of screens. */
export function useCarGate(): boolean {
  const active = useCarActive();
  const router = useRouter();
  const onCar = useSegments()[0] === 'car';
  useEffect(() => { if (active && !onCar) router.push('/car'); }, [active, onCar]); // eslint-disable-line react-hooks/exhaustive-deps
  return active;
}
