import { Pressable, StyleSheet, Text, View } from 'react-native';
import { backend, demo, useSnapshot } from '../backend';
import type { Role } from '../flow/logic';
import { colors } from '../ui/kit';

/**
 * Demo mode only: one phone stands in for both partners. Switch who is
 * holding the phone, pre-fill sample text, or start over.
 */
export function DemoBar() {
  const snap = useSnapshot(); // re-render on changes
  if (!demo) return null;
  const names = snap.shared?.names;
  const label = (r: Role) => (names?.[r] ? names[r] : r === 'A' ? 'Partner A' : 'Partner B');
  return (
    <View style={st.bar}>
      <Text style={st.title}>Demo: one phone, both partners</Text>
      <View style={st.row}>
        {(['A', 'B'] as Role[]).map((r) => (
          <Pressable key={r} accessibilityRole="button" accessibilityState={{ selected: demo!.viewing === r }}
            onPress={() => demo!.viewAs(r)} style={[st.seg, demo!.viewing === r && st.segOn]}>
            <Text style={[st.segText, demo!.viewing === r && { color: '#fff' }]}>{label(r)}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" onPress={() => demo!.fillSample()} style={st.tool}>
          <Text style={st.toolText}>Sample text</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => backend.reset()} style={st.tool}>
          <Text style={st.toolText}>Reset</Text>
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  bar: { backgroundColor: '#fff', borderBottomWidth: 1, borderColor: colors.line, paddingHorizontal: 12, paddingVertical: 8 },
  title: { fontSize: 11, color: colors.muted, marginBottom: 6 },
  row: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  seg: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: colors.line },
  segOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  segText: { fontSize: 13, color: colors.ink, fontWeight: '600' },
  tool: { paddingHorizontal: 10, paddingVertical: 7 },
  toolText: { fontSize: 13, color: colors.brand, textDecorationLine: 'underline' },
});
