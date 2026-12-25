/* Consent and privacy screens. The wording lives in flow/content.ts and is a
 * DRAFT for legal review before real users. */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { backend } from '../backend';
import { CONSENT_ITEMS, CONSENT_NOTE, CONSENT_VERSION, PRIVACY, type ConsentId } from '../flow/content';
import { Button, Header, P, Row, Small, colors } from '../ui/kit';

export function PrivacyPolicy({ onBack }: { onBack: () => void }) {
  return (
    <>
      <Header title="Privacy policy" />
      <Small style={{ color: colors.muted }}>Version {CONSENT_VERSION}</Small>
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
      aria-checked={checked}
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

/** The two consent ticks, for the first screen. `ok` is true once both are ticked. */
export function useConsent() {
  const [on, setOn] = useState<Record<ConsentId, boolean>>({ adult: false, sensitive: false });
  const [reading, setReading] = useState(false);
  const ok = CONSENT_ITEMS.every((i) => on[i.id]);
  const accept = () => backend.acceptConsent(CONSENT_VERSION, CONSENT_ITEMS.map((i) => i.id));
  const block = (
    <View style={{ marginTop: 6 }}>
      {CONSENT_ITEMS.map((i) => (
        <Check key={i.id} checked={on[i.id]} label={i.text} onToggle={() => setOn({ ...on, [i.id]: !on[i.id] })} />
      ))}
      <Row style={{ alignItems: 'center' }}>
        <Button kind="link" label="Privacy policy" onPress={() => setReading(true)} />
      </Row>
      <Small style={{ color: colors.muted }}>{CONSENT_NOTE}</Small>
      <Modal visible={reading} animationType="slide" onRequestClose={() => setReading(false)}>
        <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 20, paddingTop: 40, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
          <PrivacyPolicy onBack={() => setReading(false)} />
        </ScrollView>
      </Modal>
    </View>
  );
  return { ok, accept, block };
}

/** Only for someone already signed in who hasn't agreed to the current wording. */
export function Consent() {
  const { ok, accept, block } = useConsent();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <>
      <Header title="Bothways" />
      <P>We{'\u2019'}ve updated our privacy terms. Please agree to keep going.</P>
      {block}
      {err ? <Text style={{ color: colors.danger, marginTop: 8 }}>{err}</Text> : null}
      <Button label={busy ? 'Saving\u2026' : 'Continue'} disabled={!ok || busy} onPress={() => { setBusy(true); accept().catch((e: Error) => setErr(e.message)).finally(() => setBusy(false)); }} />
    </>
  );
}
