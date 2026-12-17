import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { checks } from './src/checks';

type Result = { name: string; ok: boolean | null; detail?: string };

export default function App() {
  const [results, setResults] = useState<Result[]>(checks.map((c) => ({ name: c.name, ok: null })));

  useEffect(() => {
    void (async () => {
      for (const [i, c] of checks.entries()) {
        let r: Result;
        try { r = { name: c.name, ok: true, detail: (await c.run()) ?? undefined }; }
        catch (e) { r = { name: c.name, ok: false, detail: String(e) }; }
        setResults((all) => all.map((x, j) => (j === i ? r : x)));
      }
    })();
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>Peekaboo spike</Text>
      {results.map((r) => (
        <Text key={r.name} selectable style={[styles.row, r.ok === false && styles.fail]}>
          {r.ok === null ? '…' : r.ok ? '✓' : '✗'} {r.name}
          {r.detail ? `\n${r.detail}` : ''}
        </Text>
      ))}
      <StatusBar style="auto" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 24, paddingTop: 64, gap: 12 },
  title: { fontSize: 22, fontWeight: '700' },
  row: { fontSize: 14 },
  fail: { color: '#b00020' },
});
