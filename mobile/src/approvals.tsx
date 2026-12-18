// New devices waiting for a parent to allow them. One watcher for all tabs, shown where it matters.
import { createContext, useContext, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../../src/client/lib/api';
import { allowSignIn, newSignIns, useApprovals } from '../../src/client/lib/approvals';
import { approveClaim, denyClaim, type ClaimReview, type FamilyDevice } from '../../src/client/lib/identity';
import type { Session } from '../../src/client/lib/session';
import { errorText, useT } from './i18n';
import { useSession } from './session';
import { Button, colors, ErrorText } from './ui';

const Claims = createContext<ClaimReview[]>([]);

export function ApprovalsProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  return <Claims.Provider value={useApprovals(session)}>{children}</Claims.Provider>;
}

/** How many devices wait for an answer. */
export function usePendingCount(): number {
  const session = useSession();
  return useContext(Claims).length + newSignIns(session).length;
}

export function Approvals() {
  const session = useSession();
  const claims = useContext(Claims);
  const fresh = newSignIns(session);
  if (!claims.length && !fresh.length) return null;
  return (
    <View style={styles.list}>
      {fresh.map((d) => <SignInCard key={d.id} session={session} d={d} />)}
      {claims.map((r) => <ClaimCard key={r.claim.device.id} session={session} r={r} />)}
    </View>
  );
}

/** Runs one answer; the card shows it is working and any error. */
function useAnswer() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const answer = async (go: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try { await go(); } catch (e) { setError(errorText(e, t)); setBusy(false); }
  };
  return { busy, error, answer };
}

function SignInCard({ session, d }: { session: Session; d: FamilyDevice }) {
  const t = useT();
  const { busy, error, answer } = useAnswer();
  const M = t.hub.monitor;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{M.newSignIn(d.accountName ?? d.name, d.agent ?? d.name)}</Text>
      <Text style={styles.body}>{M.newSignInBody}</Text>
      <ErrorText text={error} />
      <Button title={M.allow} busy={busy} onPress={() => void answer(() => allowSignIn(session, d))} />
      <Button title={M.notMe} variant="outline" disabled={busy} onPress={() => void answer(async () => { await api.signOutDevice(d.id); await session.refresh(); })} />
    </View>
  );
}

function ClaimCard({ session, r }: { session: Session; r: ClaimReview }) {
  const t = useT();
  const { busy, error, answer } = useAnswer();
  const d = r.claim.device;
  const A = t.approvals;
  return (
    <View style={[styles.card, !r.verified && styles.warn]}>
      <Text style={styles.title}>{r.verified ? A.wantsJoin(d.name, d.role === 'baby') : A.unverified(d.name)}</Text>
      <Text style={styles.body}>{r.verified ? A.verifiedBody : A.unverifiedBody}</Text>
      <ErrorText text={error} />
      {r.verified ? <Button title={A.allow} busy={busy} onPress={() => void answer(async () => { await approveClaim(session.identity, session.familyId, r.claim); await session.refresh(); })} /> : null}
      <Button title={A.notMine} variant="outline" disabled={busy} onPress={() => void answer(async () => { await denyClaim(r.claim); await session.refresh(); })} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  card: { gap: 8, backgroundColor: '#eef0ff', borderWidth: 1, borderColor: `${colors.primary}55`, borderRadius: 16, padding: 14 },
  warn: { backgroundColor: '#fff6e5', borderColor: '#e0a33a88' },
  title: { fontSize: 16, fontWeight: '800', color: colors.text },
  body: { fontSize: 14, lineHeight: 20, color: colors.muted },
});
