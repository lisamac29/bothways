import { type ReactNode, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';
import { WHY, type WhyKey } from '../flow/content';

export const colors = {
  ink: '#1f2a37',
  muted: '#6b7280',
  bg: '#fbf9f6',
  card: '#ffffff',
  brand: '#2f6f62',
  brandSoft: '#e3f0ec',
  warm: '#f7e6d7',
  accent: '#c8623e',
  line: '#e5ded6',
  danger: '#b42318',
  hint: '#fff7d6',
};

export function Header({ title, step, onPause, who }: { title: string; step?: string; onPause?: () => void; who?: string }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <View style={s.headRow}>
        <View style={s.dot} />
        <Text style={s.headTitle} accessibilityRole="header">{title}</Text>
        {step ? <Text style={s.stepper}>{step}</Text> : null}
        {onPause ? (
          <Pressable onPress={onPause} style={s.pause} accessibilityRole="button">
            <Text style={s.pauseText}>Pause</Text>
          </Pressable>
        ) : null}
      </View>
      {who ? <Text style={s.who}>{who}{'\u2019'}s phone</Text> : null}
    </View>
  );
}

type BtnKind = 'primary' | 'secondary' | 'link' | 'danger';
export function Button({ label, onPress, kind = 'primary', disabled }: { label: string; onPress: () => void; kind?: BtnKind; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!!disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [s.btn, s[`btn_${kind}`], disabled && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}
    >
      <Text style={[s.btnText, s[`btnText_${kind}`]]}>{label}</Text>
    </Pressable>
  );
}

export function Field(props: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean; autoCapitalize?: 'none' | 'characters' | 'sentences'; keyboardType?: 'default' | 'email-address' }) {
  return (
    <View style={{ marginVertical: 8 }}>
      <Text style={s.label}>{props.label}</Text>
      <TextInput
        accessibilityLabel={props.label}
        value={props.value}
        onChangeText={props.onChange}
        placeholder={props.placeholder}
        placeholderTextColor="#9ca3af"
        multiline={props.multiline}
        autoCapitalize={props.autoCapitalize}
        keyboardType={props.keyboardType}
        autoComplete={props.keyboardType === 'email-address' ? 'email' : undefined}
        style={[s.input, props.multiline && { minHeight: 72, textAlignVertical: 'top' }]}
      />
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!selected }} style={[s.chip, selected && s.chipOn]}>
      <Text style={[s.chipText, selected && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ label, children, tone }: { label?: string; children: ReactNode; tone?: 'warm' }) {
  return (
    <View style={[s.card, tone === 'warm' && { backgroundColor: colors.warm, borderColor: 'transparent' }]}>
      {label ? <Text style={s.cardLabel}>{label}</Text> : null}
      {children}
    </View>
  );
}

export function Banner({ children, tone = 'private' }: { children: ReactNode; tone?: 'private' | 'caution' | 'hint' }) {
  const bg = tone === 'private' ? colors.brandSoft : tone === 'caution' ? colors.warm : colors.hint;
  return (
    <View style={[s.banner, { backgroundColor: bg }]}>
      <Text style={[s.small, tone === 'private' && { color: colors.brand }]}>{children}</Text>
    </View>
  );
}

export function Waiting({ text }: { text: string }) {
  return (
    <View style={s.waiting}>
      <ActivityIndicator color={colors.brand} />
      <Text style={[s.p, { flex: 1, marginVertical: 0 }]}>{text}</Text>
    </View>
  );
}

export function Why({ k }: { k: WhyKey }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.why}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button">
        <Text style={s.link}>{open ? 'Hide' : 'Why this step?'}</Text>
      </Pressable>
      {open ? <Text style={[s.small, s.whyText]}>{WHY[k]}</Text> : null}
    </View>
  );
}

export function P({ children, style }: { children: ReactNode; style?: object }) {
  return <Text style={[s.p, style]}>{children}</Text>;
}
export function B({ children }: { children: ReactNode }) {
  return <Text style={{ fontWeight: '700' }}>{children}</Text>;
}
export function Small({ children, style }: { children: ReactNode; style?: object }) {
  return <Text style={[s.small, { color: colors.muted }, style]}>{children}</Text>;
}
export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, style]}>{children}</View>;
}
export function Bullets({ items }: { items: string[] }) {
  return (
    <View style={{ marginVertical: 6 }}>
      {items.map((t) => (
        <Text key={t} style={[s.p, { marginVertical: 3 }]}>{'\u2022  '}{t}</Text>
      ))}
    </View>
  );
}

export const s = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 56 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brand },
  headTitle: { flex: 1, fontSize: 17, fontWeight: '700', color: colors.ink },
  stepper: { fontSize: 12, color: colors.muted },
  pause: { backgroundColor: colors.warm, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  pauseText: { color: colors.accent, fontWeight: '700', fontSize: 13 },
  who: { fontSize: 12, color: colors.muted, marginTop: 2 },
  btn: { paddingVertical: 14, paddingHorizontal: 14, borderRadius: 12, marginTop: 10, alignItems: 'center' },
  btn_primary: { backgroundColor: colors.brand },
  btn_secondary: { backgroundColor: colors.brandSoft },
  btn_danger: { backgroundColor: colors.danger, paddingVertical: 6, alignSelf: 'flex-end', marginTop: 0 },
  btn_link: { backgroundColor: 'transparent', paddingVertical: 6, alignItems: 'flex-start' },
  btnText: { fontSize: 16, fontWeight: '600' },
  btnText_primary: { color: '#fff' },
  btnText_secondary: { color: colors.brand },
  btnText_danger: { color: '#fff', fontSize: 12, fontWeight: '700' },
  btnText_link: { color: colors.brand, textDecorationLine: 'underline', fontSize: 14, fontWeight: '400' },
  label: { fontSize: 13, fontWeight: '600', color: colors.ink, marginBottom: 5 },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, backgroundColor: '#fff', color: colors.ink },
  chip: { borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8 },
  chipOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipText: { fontSize: 13, color: colors.ink },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 14, marginVertical: 8 },
  cardLabel: { fontSize: 12, fontWeight: '600', color: colors.muted, marginBottom: 4 },
  banner: { borderRadius: 10, padding: 10, marginVertical: 8 },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, marginVertical: 12 },
  why: { marginTop: 18, borderTopWidth: 1, borderStyle: 'dashed', borderColor: colors.line, paddingTop: 6 },
  whyText: { backgroundColor: '#fff', padding: 10, borderRadius: 10, marginTop: 4, color: colors.muted },
  link: { color: colors.brand, textDecorationLine: 'underline', fontSize: 14, paddingVertical: 4 },
  p: { fontSize: 16, lineHeight: 23, color: colors.ink, marginVertical: 6 },
  small: { fontSize: 13, lineHeight: 18, color: colors.ink },
});
