/* The couple's pass: what it costs, buying it, and when it ends.
 *
 * Nothing here says who paid. Support lines, quick exit and account deletion
 * never lead here.
 */
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Text } from 'react-native';
import { type PassInfo, backend } from '../backend';
import { formatDay, formatPrice } from '../flow/price';
import { Banner, Bullets, Button, Header, P, Small, Waiting, colors } from '../ui/kit';

/** Apple and Google need their own in-app purchase, so the phone apps can't open the web payment page. */
const canBuyHere = Platform.OS === 'web' || backend.kind === 'demo';

/** How the person came back from the payment page, from ?pass= in the web address. */
export function passReturn(): 'success' | 'cancelled' | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const v = new URLSearchParams(window.location.search).get('pass');
  return v === 'success' || v === 'cancelled' ? v : null;
}
export function clearPassReturn() {
  if (passReturn()) window.history.replaceState(null, '', window.location.pathname);
}

function usePass(pollMs?: number) {
  const [pass, setPass] = useState<PassInfo | null>(null);
  const [checked, setChecked] = useState(false);
  const refresh = useCallback(async () => {
    setPass(await backend.getPass().catch(() => null));
    setChecked(true);
  }, []);
  useEffect(() => {
    refresh();
    if (!pollMs) return;
    const id = setInterval(refresh, pollMs);
    return () => clearInterval(id);
  }, [pollMs, refresh]);
  return { pass, checked, refresh };
}

const lengthOf = (p: PassInfo) => (p.months === 1 ? '1 month' : `${p.months} months`);

/** Welcome screen: the whole price, before anyone starts. */
export function PriceLine() {
  const { pass } = usePass();
  if (!pass?.enabled || !canBuyHere) return null;
  return (
    <Small>
      Your first conversation is free. After that, {formatPrice(pass)} covers both of you for {lengthOf(pass)}, and it doesn{'\u2019'}t renew
      by itself. Support lines are always free.
    </Small>
  );
}

/** Summary screen: what the next conversation needs. */
export function PassLine() {
  const { pass } = usePass();
  if (!pass?.enabled) return null;
  if (pass.endsAt) return <Small style={{ marginTop: 6 }}>Your pass covers you both until {formatDay(pass.endsAt)}.</Small>;
  if (!pass.needed) return null;
  return <Small style={{ marginTop: 6 }}>Your next conversation needs a pass: {formatPrice(pass)} for both of you, for {lengthOf(pass)}.</Small>;
}

/** Settings, beside account deletion: the one record that is kept. */
export function PassRecordNote() {
  const { pass } = usePass();
  if (!pass?.enabled) return null;
  return (
    <Small>
      If you bought a pass, we keep a payment record because the law requires it: the amount, the date and Stripe{'\u2019'}s reference number,
      without your name. Stripe, which takes the payment, keeps your payment details.
    </Small>
  );
}

export function PassScreen({ onClose }: { onClose: () => void }) {
  const { pass, checked, refresh } = usePass(3000);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const back = passReturn();

  const buy = async () => {
    setBusy(true);
    setErr('');
    try {
      const url = await backend.startCheckout();
      if (!url) await refresh();
      else if (Platform.OS === 'web') window.location.assign(url);
      else await Linking.openURL(url);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!checked) return <Waiting text={'Loading\u2026'} />;
  if (pass?.endsAt) {
    return (
      <>
        <Header title={'You\u2019re all set'} />
        <P>Your pass covers both of you until {formatDay(pass.endsAt)}. It won{'\u2019'}t renew by itself.</P>
        <Button label="Continue" onPress={onClose} />
      </>
    );
  }
  if (back === 'success') {
    return (
      <>
        <Header title="Thank you" />
        <Waiting text={'Confirming your payment. This usually takes a few seconds.'} />
        <Small>You can leave this page. Your pass will be ready when the payment is confirmed.</Small>
        <Button kind="secondary" label="Back" onPress={onClose} />
      </>
    );
  }
  if (!pass?.enabled || !canBuyHere) {
    return (
      <>
        <Header title="Another conversation" />
        <P>Passes aren{'\u2019'}t available in this version of the app yet.</P>
        <Button kind="secondary" label="Back" onPress={onClose} />
      </>
    );
  }
  return (
    <>
      <Header title="Keep talking" />
      {back === 'cancelled' ? <Banner tone="hint">Payment cancelled. You haven{'\u2019'}t been charged.</Banner> : null}
      <P>Your first conversation was free. A pass lets you have as many as you like.</P>
      <Text style={{ fontSize: 34, fontWeight: '800', color: colors.brand, marginTop: 8 }}>{formatPrice(pass)}</Text>
      <Small>One payment, total price, for {lengthOf(pass)}</Small>
      <Bullets items={[
        'Covers both of you. Only one of you pays.',
        'Doesn\u2019t renew by itself, so there\u2019s nothing to cancel.',
        'Support lines are always free.',
      ]} />
      {err ? <Text style={{ color: colors.danger, marginTop: 8 }}>{err}</Text> : null}
      <Button label={busy ? 'Opening\u2026' : `Get a pass for ${formatPrice(pass)}`} disabled={busy} onPress={buy} />
      <Button kind="secondary" label="Not now" onPress={onClose} />
      <Small style={{ marginTop: 12 }}>
        {backend.kind === 'demo'
          ? 'Demo: nothing is charged.'
          : 'You pay on a page run by Stripe. Bothways never sees your card number. Your partner will see that you two have a pass. The app doesn\u2019t say who paid.'}
      </Small>
    </>
  );
}
