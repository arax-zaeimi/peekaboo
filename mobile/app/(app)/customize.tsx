import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { DEFAULT_LAYOUT, moveGadget, TILES, useHomeLayout, type Gadget, type Tile } from '../../../src/client/lib/home';
import { useT } from '../../src/i18n';
import { Button, Chip, colors, Heading, LinkButton, Screen } from '../../src/ui';

const toggle = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

/** Customize the home screen: which sections to show, in which order, and which totals. Kept on this phone. */
export default function Customize() {
  const t = useT();
  const router = useRouter();
  const [layout, setLayout] = useHomeLayout();
  const H = t.hub.home;
  const tileName: Record<Tile, string> = {
    feed: t.hub.today.feeds, pump: t.hub.totals.pumped, sleep: t.hub.today.sleep, diaper: t.hub.today.diapers,
    med: t.hub.types.med!, temp: t.hub.types.temp!, growth: t.hub.totals.measurements, note: t.hub.totals.notes,
  };
  const move = (g: Gadget, step: -1 | 1) => setLayout({ ...layout, order: moveGadget(layout.order, g, step) });

  return (
    <Screen top>
      <LinkButton title={`‹ ${t.common.back}`} onPress={() => router.back()} />
      <Heading title={H.title} sub={H.sub} />
      {layout.order.map((g, i) => {
        const on = !layout.hidden.includes(g);
        return (
          <View key={g} style={styles.item}>
            <View style={styles.line}>
              <Switch value={on} onValueChange={() => setLayout({ ...layout, hidden: toggle(layout.hidden, g) })} accessibilityLabel={H.gadgets[g]} trackColor={{ true: colors.primary }} />
              <Text style={[styles.name, !on && { color: colors.muted }]}>{H.gadgets[g]}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={H.up(H.gadgets[g])} disabled={i === 0} onPress={() => move(g, -1)} style={[styles.arrow, i === 0 && styles.off]}><Text style={styles.arrowText}>↑</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={H.down(H.gadgets[g])} disabled={i === layout.order.length - 1} onPress={() => move(g, 1)} style={[styles.arrow, i === layout.order.length - 1 && styles.off]}><Text style={styles.arrowText}>↓</Text></Pressable>
            </View>
            {g === 'totals' && on ? (
              <View style={styles.chips}>
                {TILES.map((k) => <Chip key={k} title={tileName[k]} on={!layout.hiddenTiles.includes(k)} onPress={() => setLayout({ ...layout, hiddenTiles: toggle(layout.hiddenTiles, k) })} />)}
              </View>
            ) : null}
          </View>
        );
      })}
      <Button title={H.reset} variant="outline" onPress={() => setLayout(DEFAULT_LAYOUT)} />
      <Button title={H.done} onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { gap: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.text },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 22, color: colors.text },
  off: { opacity: 0.3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
