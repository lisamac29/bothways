import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { backend } from '../backend';
import { WEB_URL } from '../backend/config';
import { Button, Field, Header, P, Small, colors } from '../ui/kit';

/** Where the emailed link should land: this same page, so an invite code in the address is kept. */
function returnAddress() {
  return Platform.OS === 'web' && typeof window !== 'undefined'
    ? window.location.origin + window.location.pathname + window.location.search
    : WEB_URL;
}

/** The first screen for anyone not signed in. */
export function EmailSignIn({ inviteCode, onPolicy }: { inviteCode?: string; onPolicy: () => void }) {
  const auth = backend.emailAuth!;
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(auth.linkError() ?? '');
  const send = async () => {
    setBusy(true);
    setErr('');
    try { await auth.sendLink(email, returnAddress()); setSentTo(email.trim()); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  if (sentTo) {
    return (
      <>
        <Header title="Check your email" />
        <P>We sent a sign-in link to {sentTo}. It works once and expires soon. It can take a minute to arrive, so check your junk folder too.</P>
        <P>Open it in the browser you want to use for Bothways. You can close this page.</P>
        <Button kind="secondary" label="Use a different email or send again" onPress={() => setSentTo('')} />
      </>
    );
  }
  return (
    <>
      <Header title="Bothways" />
      <Text style={{ fontSize: 26, fontWeight: '800', color: colors.ink, marginVertical: 8 }} accessibilityRole="header">
        {inviteCode ? 'Your partner invited you.' : 'Talk it through, both ways.'}
      </Text>
      <P>{inviteCode ? 'Sign in with your own email address to join them.' : 'A guided conversation for two people. Sign in with your email address to start.'}</P>
      <Field label="Your email" value={email} onChange={setEmail} placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" />
      {err ? <Text style={{ color: colors.danger, marginTop: 8 }}>{err}</Text> : null}
      <Button label={busy ? 'Sending\u2026' : 'Email me a sign-in link'} disabled={busy || !/^\S+@\S+\.\S+$/.test(email.trim())} onPress={send} />
      <Small style={{ marginTop: 8 }}>There{'\u2019'}s no password. We use your email address to sign you in, and your partner won{'\u2019'}t see it in Bothways.</Small>
      <Button kind="link" label="Privacy policy" onPress={onPolicy} />
      <Small style={{ color: colors.muted }}>If you feel afraid of your partner, please talk to someone first: 1800RESPECT on 1800 737 732, or 000 in an emergency.</Small>
    </>
  );
}

/** In settings: who is signed in here, and a way to sign out without deleting anything. */
export function SignedInAs({ email, onDone }: { email: string; onDone: () => void }) {
  return (
    <View style={{ marginTop: 14 }}>
      <Small>Signed in as {email}.</Small>
      <Button kind="secondary" label="Sign out" onPress={() => { backend.emailAuth?.signOut().then(onDone, onDone); }} />
    </View>
  );
}
