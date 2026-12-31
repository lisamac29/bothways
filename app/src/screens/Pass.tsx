/* The couple's pass: what it costs, subscribing, and cancelling.
 *
 * Nothing here says that the partner pays. Support lines, quick exit and account deletion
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

/** Welcome screen: the whole price, before anyone starts. */
export function PriceLine() {
  const { pass } = usePass();
  if (!pass?.enabled || !canBuyHere) return null;
  return (
    <Small>
      Your first conversation is free. After that, a pass for both of you is {formatPrice(pass)} a month until you cancel. Support lines
      are always free.
    </Small>
  );
}

/** Summary screen: what the next conversation needs. */
export function PassLine() {
  const { pass } = usePass();
  if (!pass?.enabled || !pass.needed) return null;
  return (
    <Small style={{ marginTop: 6 }}>
      {pass.overdue ? OVERDUE : `Your next conversation needs a pass: ${formatPrice(pass)} a month for both of you, until you cancel.`}
    </Small>
  );
}

const OVERDUE = 'The last payment for your pass didn\u2019t go through. Whoever pays for it has an email from Stripe with a link to fix it.';

/** Settings: the pass, and cancelling it. Only the payer sees the charge. */
export function PassSettings() {
  const { pass, refresh } = usePass();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!pass?.enabled || !(pass.active || pass.overdue)) return null;
  const until = pass.paidUntil ? formatDay(pass.paidUntil) : '';

  const cancel = async () => {
    setBusy(true);
    setErr('');
    try { await backend.cancelPass(); await refresh(); setConfirm(false); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <>
      <Text style={{ fontWeight: '700', fontSize: 16, color: colors.ink, marginTop: 22, marginBottom: 6 }}>Your pass</Text>
      {pass.overdue ? <P>{OVERDUE}</P>
        : !pass.renews ? <P>Your pass covers you both until {until}. It{'\u2019'}s cancelled, so there are no more charges.</P>
          : pass.mine ? <P>You pay {formatPrice(pass)} a month, and it covers you both. The next payment is on {until}.</P>
            : <P>You two have a pass.</P>}
      {pass.mine && pass.renews ? (confirm ? (
        <>
          <P>
            {pass.overdue ? 'Your pass will end now, and we won\u2019t try the payment again.'
              : `You can both keep using it until ${until}. You won\u2019t be charged again.`}
          </P>
          <Button label={busy ? 'Cancelling\u2026' : 'Yes, cancel my pass'} disabled={busy} onPress={cancel} />
          <Button kind="link" label="Keep it" onPress={() => setConfirm(false)} />
        </>
      ) : <Button kind="secondary" label="Cancel my pass" onPress={() => setConfirm(true)} />) : null}
      {err ? <Text style={{ color: colors.danger, marginTop: 8 }}>{err}</Text> : null}
    </>
  );
}

/** Settings, beside account deletion: what happens to the pass, and the one record that is kept. */
export function PassRecordNote() {
  const { pass } = usePass();
  if (!pass?.enabled) return null;
  return (
    <Small>
      If you two have a pass, this ends it and stops the monthly charge, whoever pays. We keep a payment record because the law requires it:
      the price, the dates and Stripe{'\u2019'}s reference number, without your name. Stripe, which takes the payments, keeps the payment details.
    </Small>
  );
}

/** Shown when a partner has left. */
export function PassEndedNote() {
  const { pass } = usePass();
  if (!pass?.enabled) return null;
  return <P>If you two had a pass, it has ended and there are no more monthly charges.</P>;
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
  if (pass?.active) {
    return (
      <>
        <Header title={'You\u2019re all set'} />
        <P>Your pass covers both of you.</P>
        {pass.mine && pass.renews && pass.paidUntil ? (
          <P>You{'\u2019'}ll pay {formatPrice(pass)} a month, next on {formatDay(pass.paidUntil)}. You can cancel any time under Support and settings.</P>
        ) : null}
        <Button label="Continue" onPress={onClose} />
      </>
    );
  }
  if (pass?.overdue) {
    return (
      <>
        <Header title="Payment needed" />
        <P>{OVERDUE}</P>
        <Button kind="secondary" label="Back" onPress={onClose} />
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
      <Text style={{ fontSize: 34, fontWeight: '800', color: colors.brand, marginTop: 8 }}>
        {formatPrice(pass)} <Text style={{ fontSize: 18, fontWeight: '600' }}>a month</Text>
      </Text>
      <Bullets items={[
        'Covers both of you. Only one of you pays.',
        'Support lines are always free.',
      ]} />
      <Banner tone="caution">
        This is a subscription. {formatPrice(pass)} is charged today, then every month until you cancel. Cancel any time under Support and
        settings, and keep the pass until the end of the month you{'\u2019'}ve paid for. It also stops if either of you deletes your account.
      </Banner>
      {err ? <Text style={{ color: colors.danger, marginTop: 8 }}>{err}</Text> : null}
      <Button label={busy ? 'Opening\u2026' : `Subscribe for ${formatPrice(pass)} a month`} disabled={busy} onPress={buy} />
      <Button kind="secondary" label="Not now" onPress={onClose} />
      <Small style={{ marginTop: 12 }}>
        {backend.kind === 'demo'
          ? 'Demo: nothing is charged.'
          : 'You pay on a page run by Stripe. Bothways never sees your card number. Your partner will see that you two have a pass. The app doesn\u2019t say who pays.'}
      </Small>
    </>
  );
}
