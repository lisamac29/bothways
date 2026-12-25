/* Consent and privacy screens. The wording lives in flow/content.ts and is a
 * DRAFT for legal review before real users. */
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { backend } from '../backend';
import { CONSENT_ITEMS, CONSENT_VERSION, PRIVACY, type ConsentId } from '../flow/content';
import { Button, Header, P, Small, colors } from '../ui/kit';

export function PrivacyPolicy({ onBack }: { onBack: () => void }) {
  return (
    <>
      <Header title="Privacy policy" />
      <Small style={{ color: colors.muted }}>Draft wording, version {CONSENT_VERSION}</Small>
      {PRIVACY.map((sec) => (
        <View key={sec.h}>
          <Text style={{ fontWeight: '700', fontSize: 16, color: colors.ink, marginTop: 18, marginBottom: 4 }} accessibilityRole="header">{sec.h}</Text>
          {sec.p.map((t) => <P key={t}>{t}</P>)}
        </View>
      ))}
      <Button kind="secondary" label="Back" onPress={onBack} />
    </>
  );
}

function Check({ checked, label, onToggle }: { checked: boolean; label: string; onToggle: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onToggle}
      style={{ flexDirection: 'row', gap: 12, paddingVertical: 10, alignItems: 'flex-start' }}
    >
      <View style={{
        width: 24, height: 24, borderRadius: 6, borderWidth: 2, marginTop: 1,
        borderColor: checked ? colors.brand : colors.muted, backgroundColor: checked ? colors.brand : '#fff',
        alignItems: 'center', justifyContent: 'center',
      }}>
        {checked ? <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15, lineHeight: 18 }}>{'\u2713'}</Text> : null}
      </View>
      <Text style={{ flex: 1, fontSize: 16, lineHeight: 22, color: colors.ink }}>{label}</Text>
    </Pressable>
  );
}

export function Consent() {
  const [reading, setReading] = useState(false);
  const [on, setOn] = useState<Record<ConsentId, boolean>>({ adult: false, notTherapy: false, sensitive: false, policy: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const all = CONSENT_ITEMS.every((i) => on[i.id]);
  const agree = async () => {
    setBusy(true);
    setErr('');
    try { await backend.acceptConsent(CONSENT_VERSION, CONSENT_ITEMS.map((i) => i.id)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  // The policy opens in place, so the ticks are kept when the person comes back.
  if (reading) return <PrivacyPolicy onBack={() => setReading(false)} />;
  return (
    <>
      <Header title="Before you start" />
      <P>Bothways helps two partners talk through a problem, each on their own phone. Here{'\u2019'}s what you{'\u2019'}re agreeing to.</P>
      {CONSENT_ITEMS.map((i) => (
        <Check key={i.id} checked={on[i.id]} label={i.text} onToggle={() => setOn({ ...on, [i.id]: !on[i.id] })} />
      ))}
      <Button kind="link" label="Read the privacy policy" onPress={() => setReading(true)} />
      {err ? <Text style={{ color: colors.danger, marginTop: 8 }}>{err}</Text> : null}
      <Button label={busy ? 'Saving\u2026' : 'Agree and continue'} disabled={!all || busy} onPress={agree} />
      <Small style={{ marginTop: 12 }}>If you{'\u2019'}re in danger, call 000. You can delete your account and everything in it at any time under Support and settings.</Small>
    </>
  );
}
