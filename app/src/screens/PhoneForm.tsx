import { useState } from 'react';
import { Text, View } from 'react-native';
import { backend, useSnapshot } from '../backend';
import { normalisePhone } from '../flow/phone';
import { Button, Field, P, Small, colors } from '../ui/kit';

type Mode = 'link' | 'signin';

/** Two steps: send a texted code, then enter it. */
export function PhoneForm({ mode, onDone }: { mode: Mode; onDone?: () => void }) {
  const [raw, setRaw] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const auth = backend.phoneAuth;
  if (!auth) return null;

  const go = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr('');
    try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  if (!sentTo) {
    return (
      <View>
        <Field label="Mobile number" value={raw} onChange={setRaw} placeholder="0412 345 678" />
        {err ? <Text style={{ color: colors.danger }}>{err}</Text> : null}
        <Button label={busy ? 'Sending\u2026' : 'Text me a code'} disabled={busy || raw.replace(/\D/g, '').length < 8}
          onPress={() => go(async () => { const p = normalisePhone(raw); await auth.sendCode(p, mode); setSentTo(p); })} />
        <Small style={{ marginTop: 6 }}>Standard SMS rates may apply. We only use your number to sign you in.</Small>
      </View>
    );
  }
  return (
    <View>
      <P>We texted a 6-digit code to {sentTo}.</P>
      <Field label="Code" value={code} onChange={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} placeholder="123456" />
      {err ? <Text style={{ color: colors.danger }}>{err}</Text> : null}
      <Button label={busy ? 'Checking\u2026' : 'Confirm'} disabled={busy || code.length !== 6}
        onPress={() => go(async () => { await auth.verifyCode(sentTo, code, mode); onDone?.(); })} />
      <Button kind="link" label="Use a different number" onPress={() => { setSentTo(null); setCode(''); setErr(''); }} />
    </View>
  );
}

/** Optional card: keep this account by adding a phone number. Hidden in demo mode. */
export function SavePhoneCard() {
  const snap = useSnapshot();
  const [open, setOpen] = useState(false);
  // Someone signed in by email can already come back on any device.
  if (!backend.phoneAuth || snap.email) return null;
  if (snap.phone) return <Small style={{ marginTop: 12 }}>Account saved to {snap.phone}.</Small>;
  return (
    <View style={{ backgroundColor: '#fff', borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, marginTop: 14 }}>
      <Text style={{ fontWeight: '700', color: colors.ink }}>Save your account</Text>
      <Small style={{ marginTop: 4 }}>Add your mobile number so you can sign back in if you change phones. Your partner won{'\u2019'}t see it.</Small>
      {open ? <PhoneForm mode="link" onDone={() => setOpen(false)} /> : <Button kind="secondary" label="Add my number" onPress={() => setOpen(true)} />}
    </View>
  );
}
