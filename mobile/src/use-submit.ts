import { useState } from 'react';
import { errorText, useT } from './i18n';

/** Runs a form's action once at a time and keeps its error message for the screen. */
export function useSubmit() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); } catch (e) { setError(errorText(e, t)); } finally { setBusy(false); }
  };
  return { busy, error, run };
}
