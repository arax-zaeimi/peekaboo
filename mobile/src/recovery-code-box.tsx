// A recovery code to read, copy or share. Shown once after sign-up and whenever a new one is made.
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { useT } from './i18n';
import { colors, LinkButton } from './ui';

export function RecoveryCodeBox({ code }: { code: string }) {
  const a = useT().hub.auth;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };
  return (
    <>
      <View style={styles.box}>
        <Text selectable style={styles.code} numberOfLines={1} adjustsFontSizeToFit>{code}</Text>
      </View>
      <View style={styles.row}>
        <LinkButton title={copied ? a.copied : a.copy} onPress={() => void copy()} />
        <LinkButton title={a.saveFile} onPress={() => void Share.share({ message: a.codeFile(code) })} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 18, alignItems: 'center' },
  code: { fontFamily: 'monospace', fontSize: 20, letterSpacing: 1, color: colors.text, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 24 },
});
