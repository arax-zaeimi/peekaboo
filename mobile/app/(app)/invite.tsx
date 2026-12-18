import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { createInvite, inviteCode } from '../../../src/client/lib/identity';
import { platform } from '../../../src/client/lib/platform';
import { prefs } from '../../../src/client/lib/prefs';
import { errorText, useT } from '../../src/i18n';
import { useNow } from '../../src/now';
import { QrCode } from '../../src/qr-code';
import { useSession } from '../../src/session';
import { Approvals } from '../../src/approvals';
import { Button, Card, colors, ErrorText, Heading, LinkButton, Notice, Screen } from '../../src/ui';

interface LinkInvite { code: string; lookupId: string; expiresAt: number }

/** Invite another parent: a link to send, or a code to scan. They are allowed here once they open it. */
export default function Invite() {
  const t = useT();
  const router = useRouter();
  const session = useSession();
  const [inv, setInv] = useState<LinkInvite | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const now = useNow(30_000);
  const making = useRef(false);

  const make = async (fresh = false) => {
    if (making.current) return;
    making.current = true;
    setError('');
    try {
      // Reuse the link made earlier on this device while it still works, so it can be sent again.
      const saved = prefs.get<LinkInvite | null>('linkInvite', null);
      if (!fresh && saved && saved.expiresAt > Date.now() + 3600_000 && (await inviteCode(saved.lookupId)) === saved.code) { setInv(saved); return; }
      const created = await createInvite(session.familyId, session.devices, 'parent', { ttl: 'long' });
      prefs.set('linkInvite', created);
      setInv(created);
    } catch (e) { setError(errorText(e, t)); } finally { making.current = false; }
  };
  useEffect(() => { void make(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const url = inv ? `${platform().server.url}/join#${inv.code}` : '';
  const send = () => Share.share({ message: `${t.invite.shareText} ${url}` }).catch(() => {});
  const copy = async () => {
    await Clipboard.setStringAsync(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };
  const hoursLeft = inv ? Math.max(0, Math.round((inv.expiresAt - now) / 3600_000)) : 0;

  return (
    <Screen top>
      <LinkButton title={`‹ ${t.common.back}`} onPress={() => router.back()} />
      <Heading title={t.invite.heading} sub={t.invite.intro} />
      <Approvals />
      <ErrorText text={error} />
      {inv ? (
        <Card>
          <View style={styles.qr}><QrCode text={url} /></View>
          <Button title={t.invite.send} onPress={() => void send()} />
          <Button title={t.invite.copy} variant="outline" onPress={() => void copy()} />
          <Notice text={copied ? '✓' : ''} />
          <Text style={styles.sub}>{t.invite.works(hoursLeft)}</Text>
          <LinkButton title={t.invite.newLink} onPress={() => void make(true)} />
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  qr: { alignItems: 'center', padding: 8 },
  sub: { fontSize: 14, color: colors.muted },
});
