import { useEffect, useState } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { backend, useSnapshot } from '../backend';
import { WEB_URL } from '../backend/config';
import {
  BIG_TOPICS_NOTE, CREDITS, RESOURCES, TIMEOUT_CHOICES, TOPICS, WHY,
} from '../flow/content';
import {
  type Action, type Prep, type PrivateState, type Role, type SharedState,
  REPAIRS, other, screenFor, softStartup, speakerOf,
} from '../flow/logic';
import { EmailSignIn, SignedInAs } from './EmailSignIn';
import { PhoneForm, SavePhoneCard } from './PhoneForm';
import { Consent, PrivacyPolicy, useConsent } from './Privacy';
import { Cover, ExitTab, useCover } from './QuickExit';
import { soundsAfraid } from '../flow/support';
import {
  type WordingIssue, FEELINGS, buildProblem, harshWording, isStopRequest, isThoughtNotFeeling, problemWording,
  suggestTopicName, toggleFeeling, wordingAdvice,
} from '../flow/wording';
import {
  B, Banner, Bullets, Button, Card, Chip, Field, Header, P, Row, Small, Waiting, Why, colors, s as kit,
} from '../ui/kit';

type Ctx = {
  role: Role;
  sh: SharedState;
  priv: PrivateState;
  me: string;
  them: string;
  act: (a: Action) => void;
  pause?: () => void;
};

const run = (p: Promise<unknown>, onError?: (e: Error) => void) =>
  p.catch((e: Error) => (onError ? onError(e) : console.warn(e)));

export function Flow({ inviteCode }: { inviteCode?: string } = {}) {
  const snap = useSnapshot();
  const [joining, setJoining] = useState(!!inviteCode);
  const [inviteSeen, setInviteSeen] = useState(false);
  const { cover, exit, reopen } = useCover();
  const [policy, setPolicy] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [phoneSignIn, setPhoneSignIn] = useState(false);
  const [settings, setSettings] = useState(false);

  if (cover) return <Cover onReopen={reopen} />;
  if (!snap.loaded || cover === null) return <View style={st.screen}><Waiting text="Loading\u2026" /></View>;
  const page = (children: React.ReactNode) => (
    <View style={{ flex: 1 }}>
      <ScrollView style={st.screen} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      <ExitTab onExit={exit} />
    </View>
  );
  if (policy) return page(<PrivacyPolicy onBack={() => setPolicy(false)} />);
  if (backend.emailAuth && !snap.signedIn) return page(<EmailSignIn inviteCode={inviteCode} onPolicy={() => setPolicy(true)} />);
  // Someone new agrees on the next screen, with their name. This is for a couple already under way when the wording changes.
  if (!snap.consented && snap.role) return page(<Consent />);
  if (settings) {
    return page(
        <Settings
          inCouple={!!snap.shared && !!snap.role}
          partner={snap.shared && snap.role ? snap.shared.names[other(snap.role)] || 'your partner' : 'your partner'}
          onClose={() => setSettings(false)}
          onLeft={() => { setSettings(false); setJoining(false); setInviteSeen(false); setPhoneSignIn(false); }}
          onPolicy={() => setPolicy(true)}
        />,
    );
  }

  const name = screenFor(snap.shared, snap.priv, snap.role, { inviteSeen, joining });
  let body: React.ReactNode;

  if (!snap.shared || !snap.role) {
    body = phoneSignIn
      ? <PhoneSignIn onBack={() => setPhoneSignIn(false)} />
      : name === 'join'
        ? <Join initialCode={inviteCode} onBack={() => setJoining(false)} />
        : <Welcome onJoin={() => setJoining(true)} onPhone={() => setPhoneSignIn(true)} />;
  } else {
    const sh = snap.shared;
    const role = snap.role;
    const inSession = !!sh.phase && sh.phase !== 'done' && !sh.timeout;
    const ctx: Ctx = {
      role, sh, priv: snap.priv,
      me: sh.names[role] || `Partner ${role}`,
      them: sh.names[other(role)] || 'your partner',
      act: (a) => run(backend.dispatch(a)),
      pause: inSession ? () => setPauseOpen(true) : undefined,
    };
    const screens: Record<string, () => React.ReactNode> = {
      invite: () => <Invite c={ctx} onNext={() => setInviteSeen(true)} />,
      locked: () => <Locked c={ctx} />,
      waitPartner: () => <WaitPartner c={ctx} />,
      problem: () => <Problem c={ctx} />,
      waitProblem: () => <WaitProblem c={ctx} />,
      topic: () => <Topic c={ctx} />,
      waitTopic: () => <WaitTopic c={ctx} />,
      acceptTopic: () => <AcceptTopic c={ctx} />,
      prep: () => <PrepScreen c={ctx} />,
      waitPrep: () => <WaitPrep c={ctx} />,
      ready: () => <Ready c={ctx} />,
      timeout: () => <Timeout c={ctx} />,
      appreciate: () => <Appreciate c={ctx} />,
      floor: () => <Floor c={ctx} />,
      pattern: () => <Pattern c={ctx} />,
      agree: () => <Agree c={ctx} />,
      debrief: () => <DebriefScreen c={ctx} />,
      summary: () => <Summary c={ctx} />,
    };
    body = screens[name]();
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={st.screen} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
        {body}
        <Pressable accessibilityRole="button" onPress={() => setSettings(true)} style={{ marginTop: 28, alignSelf: 'center' }}>
          <Text style={kit.link}>Support and settings</Text>
        </Pressable>
      </ScrollView>
      <PauseSheet
        open={pauseOpen && !!snap.shared?.phase && !snap.shared?.timeout}
        onClose={() => setPauseOpen(false)}
        onPick={(m) => { setPauseOpen(false); run(backend.dispatch({ type: 'startTimeout', minutes: m })); }}
      />
      <ExitTab onExit={exit} />
    </View>
  );
}

// ---------- before linking ----------

function PhoneSignIn({ onBack }: { onBack: () => void }) {
  return (
    <>
      <Header title="Sign in with your phone" />
      <P>If you saved your Bothways account to your mobile number, we{'\u2019'}ll text you a code.</P>
      <PhoneForm mode="signin" />
      <Button kind="secondary" label="Back" onPress={onBack} />
    </>
  );
}

/** Records consent first if this person hasn't agreed yet, then runs the step. */
function withConsent(consent: ReturnType<typeof useConsent>, step: () => Promise<void>) {
  return backend.getSnapshot().consented ? step() : consent.accept().then(step);
}

function Welcome({ onJoin, onPhone }: { onJoin: () => void; onPhone: () => void }) {
  const snap = useSnapshot();
  const consent = useConsent();
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const ready = snap.consented || consent.ok;
  return (
    <>
      <Header title="Bothways" />
      <Text style={st.hero}>Talk it through, both ways.</Text>
      <P style={{ color: colors.muted }}>A guided conversation for two people, each on their own phone.</P>
      <Field label="Your first name" value={name} onChange={setName} placeholder="e.g. Sam" />
      {snap.consented ? null : consent.block}
      <Button label="Start a new couple" disabled={!ready} onPress={() => run(withConsent(consent, () => backend.createCouple(name)), (e) => setErr(e.message))} />
      <Button kind="secondary" label="I have a code from my partner" onPress={onJoin} />
      {err ? <Text style={st.error}>{err}</Text> : null}
      {backend.phoneAuth && !backend.emailAuth ? <Button kind="link" label="Saved your account? Sign in with your phone" onPress={onPhone} /> : null}
    </>
  );
}

function Join({ onBack, initialCode }: { onBack: () => void; initialCode?: string }) {
  const snap = useSnapshot();
  const consent = useConsent();
  const ready = snap.consented || consent.ok;
  const [name, setName] = useState('');
  const [code, setCode] = useState(initialCode ?? '');
  const [err, setErr] = useState('');
  return (
    <>
      <Header title="Join your partner" />
      <P>{initialCode ? 'Your partner invited you. Add your name to start.' : 'Enter the 6-letter code from your partner\u2019s phone.'}</P>
      <Field label="Your first name" value={name} onChange={setName} placeholder="e.g. Alex" />
      <Field label="Code" value={code} onChange={(v) => setCode(v.toUpperCase())} placeholder="ABC234" autoCapitalize="characters" />
      {snap.consented ? null : consent.block}
      {err ? <Text style={st.error}>{err}</Text> : null}
      <Button label="Link our phones" disabled={!ready} onPress={() => run(withConsent(consent, () => backend.joinCouple(code, name)), (e) => setErr(e.message))} />
      <Button kind="secondary" label="Back" onPress={onBack} />
    </>
  );
}

function inviteLink(code: string) {
  // On the web, use wherever this copy is hosted; in the app, the hosted web version.
  const base = Platform.OS === 'web' && typeof window !== 'undefined'
    ? window.location.href.replace(/\/(join)?(\?.*)?(#.*)?$/, '')
    : WEB_URL;
  return `${base}/join?code=${encodeURIComponent(code)}`;
}

function inviteMessage(c: Ctx) {
  return `${c.me} has invited you to Bothways, an app for guided conversations as a couple. Open this link on your phone: ${inviteLink(c.sh.code)} (or enter code ${c.sh.code} in the app).`;
}

/** Opens the person's own email app with the invite written. They add the address and send it. */
function emailInvite(c: Ctx) {
  return Linking.openURL(`mailto:?subject=${encodeURIComponent(`${c.me} has invited you to Bothways`)}&body=${encodeURIComponent(inviteMessage(c))}`);
}

/** Share the invite: the share sheet where there is one, otherwise copy it. Returns a note to show, if any. */
async function shareInvite(c: Ctx): Promise<string> {
  const message = inviteMessage(c);
  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { share?: (d: { text: string }) => Promise<void> }) : null;
    if (nav?.share) {
      try { await nav.share({ text: message }); return ''; } catch { /* cancelled or blocked: fall through to copy */ }
    }
    try { await navigator.clipboard.writeText(message); return 'Invite copied. Paste it into a message to your partner.'; } catch {
      return `Send your partner this link: ${inviteLink(c.sh.code)}`;
    }
  }
  await Share.share({ message });
  return '';
}

function Invite({ c, onNext }: { c: Ctx; onNext: () => void }) {
  const [err, setErr] = useState('');
  return (
    <>
      <Header title="Invite your partner" who={c.me} />
      <P>Send them an invite, or give them this code:</P>
      <Text style={st.code} selectable>{c.sh.code}</Text>
      {!c.sh.joined ? (
        <Button label="Email invite" onPress={() => run(emailInvite(c), () => setErr('No email app opened. Use Share invite instead.'))} />
      ) : null}
      {!c.sh.joined ? (
        <Button kind="secondary" label="Share invite" onPress={() => run(shareInvite(c).then(setErr), () => setErr('Sharing isn\u2019t available here. Tell your partner the code instead.'))} />
      ) : null}
      {err ? <Small>{err}</Small> : null}
      <Waiting text="Waiting for your partner to join. You'll both start as soon as they do." />
    </>
  );
}

function ResourceList() {
  return (
    <>
      {RESOURCES.map((r) => (
        <View key={r.name} style={st.resource}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: colors.ink }}>{r.name}</Text>
            <Small>{r.detail}</Small>
          </View>
          <Pressable style={st.call} accessibilityRole="link" onPress={() => Linking.openURL(`tel:${r.phone.replace(/\s/g, '')}`)}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{r.phone}</Text>
          </Pressable>
        </View>
      ))}
    </>
  );
}

function Settings({ inCouple, partner, onClose, onLeft, onPolicy }: { inCouple: boolean; partner: string; onClose: () => void; onLeft: () => void; onPolicy: () => void }) {
  const snap = useSnapshot();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const leave = async () => {
    setBusy(true);
    setErr('');
    try { await backend.reset(); onLeft(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <>
      <Header title="Support and settings" />
      <Button kind="secondary" label="Back" onPress={onClose} />
      <Text style={st.section}>Support lines</Text>
      <ResourceList />
      {snap.email ? <SignedInAs email={snap.email} onDone={onLeft} /> : <SavePhoneCard />}
      <Text style={st.section}>Privacy</Text>
      <Button kind="link" label="Read the privacy policy" onPress={onPolicy} />
      <Small>Quick exit: the red Exit button on every screen hides Bothways at once. In the app it shows a weather screen; press and hold the temperature for 3 seconds to come back.</Small>
      {backend.kind === 'supabase' ? (
        <>
          <Text style={st.section}>Delete my account and data</Text>
          <P>
            This deletes your account, your private notes, your ratings and your sign-in details.
            {inCouple ? ` It also removes you from the couple. ${partner}\u2019s phone will say that joint conversations have ended.` : ''} This can{'\u2019'}t be undone.
          </P>
          {confirm ? (
            <>
              <Button kind="primary" label={busy ? 'Deleting\u2026' : 'Yes, delete my account and data'} disabled={busy} onPress={leave} />
              <Button kind="link" label="Cancel" onPress={() => setConfirm(false)} />
            </>
          ) : (
            <Button kind="secondary" label={inCouple ? 'Leave and delete my account' : 'Delete my account'} onPress={() => setConfirm(true)} />
          )}
          {err ? <Text style={st.error}>{err}</Text> : null}
        </>
      ) : null}
      <Small style={{ marginTop: 24 }}>{CREDITS}</Small>
    </>
  );
}

function Locked({ c }: { c: Ctx }) {
  return (
    <>
      <Header title="Joint conversations have ended" who={c.me} />
      <P>Your partner is no longer linked with you on Bothways. To start again, delete your account under Support and settings, then create a new couple.</P>
      <P>If you{'\u2019'}d like to talk things through, a counsellor can help. Support lines are listed under Support and settings below.</P>
    </>
  );
}

function WaitPartner({ c }: { c: Ctx }) {
  const [note, setNote] = useState('');
  return (
    <>
      <Header title="Almost there" who={c.me} />
      <Waiting text={!c.sh.joined
        ? `Waiting for your partner to join with code ${c.sh.code}.`
        : `Waiting for ${c.them}.`} />
      {!c.sh.joined ? <Button kind="secondary" label="Share invite" onPress={() => run(shareInvite(c).then(setNote), () => setNote('Sharing isn\u2019t available here. Tell your partner the code instead.'))} /> : null}
      {note ? <Small>{note}</Small> : null}
    </>
  );
}

// ---------- topic and prep ----------

function Hint({ children }: { children: React.ReactNode }) {
  return <View style={st.rephrase}><Text style={kit.small}>{children}</Text></View>;
}

/** Says why the wording may land badly. Never blocks, and stays quiet about violence or fear (see flow/support.ts). */
function HarshHint({ text, them }: { text: string; them: string }) {
  const issue = soundsAfraid(text) ? null : harshWording(text);
  return issue ? <Hint>{wordingAdvice(issue, them)}</Hint> : null;
}

/** Shown only on the phone of the person typing. See flow/support.ts. */
function SupportNote({ texts }: { texts: string[] }) {
  if (!soundsAfraid(...texts)) return null;
  return (
    <Card tone="warm" label="Just for you">
      <P>What you wrote sounds like more than an everyday disagreement. You don{'\u2019'}t have to share it or keep going, and it isn{'\u2019'}t your fault.</P>
      <P>You can talk to someone privately, any time: 1800RESPECT on 1800 737 732. If you{'\u2019'}re in danger, call 000.</P>
    </Card>
  );
}

function FeelingChips({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const chosen = value.trim().split(/\s+and\s+/i);
  return (
    <Row style={{ marginBottom: 6 }}>
      {FEELINGS.map((f) => <Chip key={f} label={f} selected={chosen.includes(f)} onPress={() => onChange(toggleFeeling(value, f))} />)}
    </Row>
  );
}

/** Helps the person say it again as what happened and how it felt, in their own words. */
function Reworder({ issue, them, onUse }: { issue: WordingIssue; them: string; onUse: (v: string) => void }) {
  const [happened, setHappened] = useState('');
  const [feel, setFeel] = useState('');
  const [hope, setHope] = useState('');
  const afraid = soundsAfraid(happened, hope);
  const built = afraid ? '' : buildProblem(happened, feel, hope);
  return (
    <View style={st.rephrase}>
      <Text style={kit.small}>{wordingAdvice(issue, them)}</Text>
      <Text style={[kit.small, { marginTop: 8, fontWeight: '700' }]}>Try it this way</Text>
      <Field label="One recent time it happened" value={happened} onChange={setHappened} placeholder="e.g. I washed up alone on Tuesday night" />
      <HarshHint text={happened} them={them} />
      <Text style={[kit.label, { marginTop: 4 }]}>It left me feeling</Text>
      <FeelingChips value={feel} onChange={setFeel} />
      <Field label="I was hoping for (optional)" value={hope} onChange={setHope} placeholder="e.g. some time to unwind together" />
      <SupportNote texts={[happened, hope]} />
      {built ? <View style={st.preview}><P>{built}</P></View> : null}
      {afraid ? null : <Button kind="secondary" label="Use this wording" disabled={!built} onPress={() => onUse(built)} />}
    </View>
  );
}

/** Keeps the talk on the chosen topic, with a place to park anything else. */
function TopicBar({ c }: { c: Ctx }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const parked = c.sh.parked;
  return (
    <View style={st.topicBar}>
      <Text style={kit.small}><B>Talking about:</B> {c.sh.topic.text}</Text>
      <Pressable accessibilityRole="button" onPress={() => setOpen(!open)}>
        <Text style={kit.link}>
          {open ? 'Close' : 'Something else came up? Park it for later'}{parked.length && !open ? ` (${parked.length} parked)` : ''}
        </Text>
      </Pressable>
      {open ? (
        <>
          <Field label="Topic to park" value={text} onChange={setText} placeholder="e.g. who books the holidays" />
          <Button kind="secondary" label="Park it" disabled={!text.trim()} onPress={() => { c.act({ type: 'park', text }); setText(''); setOpen(false); }} />
          {parked.length ? <Small style={{ marginTop: 6 }}>Parked: {parked.join(' \u00b7 ')}</Small> : null}
          <Why k="park" />
        </>
      ) : null}
    </View>
  );
}

function Problem({ c }: { c: Ctx }) {
  const [text, setText] = useState(c.sh.problems[c.role]);
  const issue = soundsAfraid(text) ? null : problemWording(text);
  return (
    <>
      <Header title={'What\u2019s the problem?'} step="Step 3 of 6" who={c.me} />
      <P>In a sentence or two, what{'\u2019'}s the problem for you right now?</P>
      <Bullets items={[
        'Describe what happens and how it affects you.',
        `Leave out what\u2019s wrong with ${c.them} as a person.`,
        'Pick one problem, not a list.',
      ]} />
      <Field multiline label="The problem, as I see it" value={text} onChange={setText} placeholder={'e.g. After dinner the dishes sit until morning, and I end up doing them tired.'} />
      <SupportNote texts={[text]} />
      {issue ? <Reworder issue={issue} them={c.them} onUse={setText} /> : null}
      <Banner>{c.them} will see what you write here, and you{'\u2019'}ll see theirs.</Banner>
      <Button label={`Share with ${c.them}`} disabled={!text.trim()} onPress={() => c.act({ type: 'submitProblem', text })} />
      <Banner tone="caution">{BIG_TOPICS_NOTE}</Banner>
      <Why k="problem" />
    </>
  );
}

function WaitProblem({ c }: { c: Ctx }) {
  return (
    <>
      <Header title={'What\u2019s the problem?'} step="Step 3 of 6" who={c.me} />
      <Card label="You wrote"><P>{c.sh.problems[c.role]}</P></Card>
      <Waiting text={`Waiting for ${c.them} to describe the problem as they see it.`} />
      <Button kind="secondary" label="Edit mine" onPress={() => c.act({ type: 'editProblem' })} />
    </>
  );
}

function Topic({ c }: { c: Ctx }) {
  const [custom, setCustom] = useState('');
  const [naming, setNaming] = useState<string | null>(null);
  const o = other(c.role);
  return (
    <>
      <Header title="How you each see it" step="Step 3 of 6" who={c.me} />
      <Card label="You wrote"><P>{c.sh.problems[c.role]}</P></Card>
      <Card tone="warm" label={`${c.them} wrote`}><P>{c.sh.problems[o]}</P></Card>
      <P>Often these are the same problem from two sides. Choose one to talk about first.</P>
      {naming === null ? (
        <>
          <Button label="Start with mine" onPress={() => setNaming(suggestTopicName(c.sh.problems[c.role]))} />
          <Button kind="secondary" label={`Start with ${c.them}\u2019s`} onPress={() => setNaming(suggestTopicName(c.sh.problems[o]))} />
        </>
      ) : (
        <Card>
          <Field label="Give it a short name you could both live with" value={naming} onChange={setNaming} placeholder="e.g. Sharing the housework" />
          <Small>This stays at the top of both phones while you talk, so keep it neutral.</Small>
          <HarshHint text={naming} them={c.them} />
          <Button label="Suggest this name" disabled={!naming.trim()} onPress={() => c.act({ type: 'pickTopic', text: naming })} />
          <Button kind="link" label="Choose again" onPress={() => setNaming(null)} />
        </Card>
      )}
      <Text style={{ fontWeight: '700', marginTop: 18 }}>Or pick something smaller to practise on</Text>
      <Row style={{ marginTop: 8 }}>{TOPICS.map((t) => <Chip key={t} label={t} onPress={() => c.act({ type: 'pickTopic', text: t })} />)}</Row>
      <Field label="Or write your own" value={custom} onChange={setCustom} placeholder="e.g. Planning holidays" />
      <Button kind="secondary" label="Suggest this topic" disabled={!custom.trim()} onPress={() => c.act({ type: 'pickTopic', text: custom })} />
      <Why k="topic" />
    </>
  );
}

function WaitTopic({ c }: { c: Ctx }) {
  return (
    <>
      <Header title="Topic suggested" step="Step 3 of 6" who={c.me} />
      <Text style={st.pill}>{c.sh.topic.text}</Text>
      <Waiting text={`Waiting for ${c.them} to agree to this topic.`} />
      <Button kind="secondary" label="Change topic" onPress={() => c.act({ type: 'withdrawTopic' })} />
    </>
  );
}

function AcceptTopic({ c }: { c: Ctx }) {
  return (
    <>
      <Header title="Topic suggested" step="Step 3 of 6" who={c.me} />
      <P>{c.them} would like to talk about:</P>
      <Text style={st.pill}>{c.sh.topic.text}</Text>
      <Button label={'OK, let\u2019s talk about this'} onPress={() => c.act({ type: 'acceptTopic' })} />
      <Button kind="secondary" label="Suggest something else" onPress={() => c.act({ type: 'withdrawTopic' })} />
      <Why k="topic" />
    </>
  );
}

function PrepScreen({ c }: { c: Ctx }) {
  // Re-seed the draft if saved prep changes underneath (e.g. demo sample fill).
  return <PrepForm key={JSON.stringify(c.priv.prep)} c={c} />;
}

function PrepForm({ c }: { c: Ctx }) {
  const [p, setP] = useState<Prep>(c.priv.prep);
  const set = (k: keyof Prep) => (v: string) => setP({ ...p, [k]: v });
  const opener = softStartup(p);
  // One private answer about violence or fear quiets the wording advice on every box here.
  const afraid = soundsAfraid(p.fact, p.feel, p.need, p.request, p.fear, p.pattern);
  const finish = async () => {
    await backend.savePrivate({ prep: p });
    await backend.dispatch({ type: 'prepDone', pattern: p.pattern, appreciate: p.appreciate });
  };
  return (
    <>
      <Header title="Get ready privately" step="Step 4 of 6" who={c.me} />
      <Banner>This is just for you. You{'\u2019'}ll choose what to say out loud.</Banner>
      <Text style={[st.pill, { alignSelf: 'flex-start', fontSize: 13 }]}>{c.sh.topic.text}</Text>
      <Field multiline label={'What happened? (describe it the way a camera would)'} value={p.fact} onChange={set('fact')} placeholder="e.g. the dishes were left in the sink overnight" />
      {afraid ? null : <HarshHint text={p.fact} them={c.them} />}
      <Field label="How did you feel?" value={p.feel} onChange={set('feel')} placeholder="e.g. tired and taken for granted" />
      {!afraid && isThoughtNotFeeling(p.feel) ? <Hint>That{'\u2019'}s a thought about {c.them}. What feeling sits under it?</Hint> : null}
      <FeelingChips value={p.feel} onChange={set('feel')} />
      <Field multiline label="What matters to you underneath?" value={p.need} onChange={set('need')} placeholder={'e.g. feeling like we\u2019re a team at home'} />
      {afraid ? null : <HarshHint text={p.need} them={c.them} />}
      <Field multiline label={'What\u2019s one specific thing you\u2019d like to ask for?'} value={p.request} onChange={set('request')} placeholder="e.g. clear up with me straight after dinner" />
      {afraid ? null : <HarshHint text={p.request} them={c.them} />}
      {!afraid && isStopRequest(p.request) ? <Hint>It{'\u2019'}s easier to say yes to something than to stop something. What would you like {c.them} to do instead?</Hint> : null}
      <View style={st.preview}>
        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.brand }}>Your gentle opener</Text>
        <P>{opener || 'Fill in the boxes above to build it.'}</P>
      </View>
      <Field multiline label={'Underneath, is there a worry? (optional, private)'} value={p.fear} onChange={set('fear')} placeholder={'e.g. that I don\u2019t matter as much as your work'} />
      <Small>Only you see this. You can choose to say it out loud if it feels safe.</Small>
      <Why k="fear" />
      <Field multiline label="When this comes up, what do you tend to do?" value={p.pattern} onChange={set('pattern')} placeholder="e.g. go quiet and do it myself" />
      <Small>Your partner will see this answer when you name your pattern together.</Small>
      <Field multiline label={`One thing you appreciate about ${c.them}`} value={p.appreciate} onChange={set('appreciate')} placeholder="e.g. how you make me laugh after a long day" />
      <Small>Your partner will see this one too.</Small>
      <SupportNote texts={[p.fact, p.feel, p.need, p.request, p.fear, p.pattern]} />
      <Button label={'I\u2019m prepared'} onPress={() => run(finish())} />
      <Why k="prep" />
    </>
  );
}

function WaitPrep({ c }: { c: Ctx }) {
  return (
    <>
      <Header title={'You\u2019re prepared'} step="Step 4 of 6" who={c.me} />
      <Waiting text={`${c.them} is still preparing privately.`} />
      <Button kind="secondary" label="Edit my prep" onPress={() => c.act({ type: 'editPrep' })} />
    </>
  );
}

function Ready({ c }: { c: Ctx }) {
  const mine = c.sh.ready[c.role];
  return (
    <>
      <Header title="Ready to talk?" step="Step 5 of 6" who={c.me} />
      <P>Sit together, phones in hand. The app will guide you one turn at a time.</P>
      <Bullets items={['One person holds the floor at a time.', 'The listener says back what they heard before replying.', 'Either of you can tap Pause at any time.']} />
      {mine
        ? <Waiting text={`Waiting for ${c.them} to tap ready.`} />
        : <Button label={'I\u2019m ready'} onPress={() => c.act({ type: 'ready' })} />}
      {!mine && c.sh.ready[other(c.role)] ? <P style={st.ok}>{c.them} is ready.</P> : null}
      <Why k="ready" />
    </>
  );
}

// ---------- the conversation ----------

function Appreciate({ c }: { c: Ctx }) {
  const o = other(c.role);
  return (
    <>
      <Header title="Start with something good" step="Step 5 of 6" who={c.me} onPause={c.pause} />
      <TopicBar c={c} />
      <P>Take turns reading these out loud.</P>
      <Card tone="warm" label={`${c.them} appreciates about you:`}><P>{c.sh.shared[o].appreciate || `${c.them} didn\u2019t write one. They can say something out loud if they\u2019d like to, or you can move on.`}</P></Card>
      <Card label={`You wrote about ${c.them}:`}><P>{c.sh.shared[c.role].appreciate || 'You didn\u2019t write one. You can say something small out loud, or move on.'}</P></Card>
      {c.sh.thanked[c.role]
        ? <Waiting text={`Waiting for ${c.them}.`} />
        : <Button label={'We\u2019ve shared these'} onPress={() => c.act({ type: 'thank' })} />}
      <Why k="appreciate" />
    </>
  );
}

function Floor({ c }: { c: Ctx }) {
  const sh = c.sh;
  const sp = speakerOf(sh);
  const amSpeaker = c.role === sp;
  const spName = sh.names[sp];
  const liName = sh.names[other(sp)];
  const [para, setPara] = useState('');
  const [valid, setValid] = useState('');

  let body: React.ReactNode = null;
  if (sh.step === 'speak') {
    body = amSpeaker ? (
      <>
        <P>Say your opener out loud, in your own words. Keep it short, talk about you rather than them, and stick to this one topic.</P>
        <Card label="Your opener"><P>{softStartup(c.priv.prep) || 'You didn\u2019t write one, and that\u2019s fine. You could finish one of these out loud: \u201cThe hard part of this for me is\u2026\u201d, or \u201cI don\u2019t know what to say yet, but I\u2019d like\u2026\u201d'}</P></Card>
        {c.priv.prep.fear ? (
          <Card tone="warm" label="If it feels safe, you could also share the worry underneath">
            <P>{c.priv.prep.fear}</P>
          </Card>
        ) : null}
        {sh.tries > 0 ? <Banner tone="hint">Try saying the part they missed a different way.</Banner> : null}
        <Button label={'I\u2019ve said it'} onPress={() => c.act({ type: 'spoke' })} />
      </>
    ) : (
      <>
        <P><B>Just listen.</B> Don{'\u2019'}t defend, explain or fix yet. You{'\u2019'}ll get your turn.</P>
        <P>Try to catch what {spName} feels and what they need.</P>
        <Waiting text={`${spName} is speaking\u2026`} />
      </>
    );
  } else if (sh.step === 'paraphrase') {
    body = amSpeaker ? (
      <Waiting text={`${liName} is putting what they heard into words.`} />
    ) : (
      <>
        <P>Say back what you heard, then type the gist so {spName} can check it.</P>
        <Field multiline label={'What I heard you say is\u2026'} value={para} onChange={setPara} placeholder="e.g. you feel tired when the dishes are left, and you'd like us to clear up together" />
        <HarshHint text={para} them={spName} />
        <Field multiline label={'It makes sense that you feel that way because\u2026 (optional)'} value={valid} onChange={setValid} placeholder={'e.g. you\u2019ve been working late all week'} />
        <Button label={`Check with ${spName}`} disabled={!para.trim()} onPress={() => { c.act({ type: 'submitParaphrase', paraphrase: para, validation: valid }); setPara(''); setValid(''); }} />
      </>
    );
  } else if (sh.step === 'consider') {
    body = amSpeaker ? (
      <Waiting text={`${liName} is taking a moment to consider what you said.`} />
    ) : (
      <>
        <P><B>Before you reply, consider {spName}{'\u2019'}s side.</B> You don{'\u2019'}t have to agree to understand.</P>
        <Bullets items={[
          `What might ${spName} be feeling right now?`,
          'Which part of what they said makes sense to you, even if you see it differently?',
          'Is there a worry underneath what they said?',
        ]} />
        <Button label={sh.turnIndex === 0 ? 'I\u2019ve considered it. My turn to speak' : 'I\u2019ve considered it'} onPress={() => c.act({ type: 'considered' })} />
        <Why k="consider" />
      </>
    );
  } else {
    body = amSpeaker ? (
      <>
        <P>{liName} heard:</P>
        <Card>
          <P>{sh.paraphrase}</P>
          {sh.validation ? <Small>It makes sense because {sh.validation.replace(/^because\s*/i, '')}</Small> : null}
        </Card>
        <P>Is that what you meant?</P>
        <Button label={'Yes, that\u2019s it'} onPress={() => c.act({ type: 'confirmYes' })} />
        <Button kind="secondary" label="Not quite, let me clarify" onPress={() => c.act({ type: 'confirmNo' })} />
      </>
    ) : (
      <Waiting text={`Checking with ${spName}\u2026`} />
    );
  }

  return (
    <>
      <Header title="Speaker and listener" step={`Turn ${sh.turnIndex + 1} of 2`} who={c.me} onPause={c.pause} />
      <TopicBar c={c} />
      <View style={[st.floor, amSpeaker && { backgroundColor: colors.brand }]}>
        <Text style={[st.floorText, amSpeaker && { color: '#fff' }]}>{amSpeaker ? 'You have the floor' : `${spName} has the floor`}</Text>
      </View>
      {body}
      <RepairBar c={c} />
      <Why k="floor" />
    </>
  );
}

function RepairBar({ c }: { c: Ctx }) {
  const [open, setOpen] = useState(false);
  const r = c.sh.repair;
  return (
    <View style={{ marginTop: 14 }}>
      {r ? (
        <Card tone="warm" label={r.by === c.role ? 'You said' : `${c.sh.names[r.by]} says`}>
          <P style={{ fontWeight: '600' }}>{'\u201c'}{r.text}{'\u201d'}</P>
        </Card>
      ) : null}
      <Button kind="link" label={open ? 'Hide repair phrases' : 'Getting heated? Use a repair phrase'} onPress={() => setOpen(!open)} />
      {open ? (
        <>
          <Row>
            {REPAIRS.map((t) => (
              <Chip key={t} label={t} onPress={() => { c.act({ type: 'repair', text: t }); setOpen(false); }} />
            ))}
          </Row>
          <Small style={{ marginTop: 6 }}>Say it out loud too. It shows on both phones.</Small>
          <Why k="repair" />
        </>
      ) : null}
    </View>
  );
}

/** Reads on from "Sam tends to". */
const tendsTo = (v: string) => v.trim().replace(/^i\s+(tend to\s+)?(?!am\b)/i, '') || '\u2026 (not written yet: say it out loud if you can)';

function Pattern({ c }: { c: Ctx }) {
  const { names, shared } = c.sh;
  return (
    <>
      <Header title="Name the pattern, together" step="Step 5 of 6" who={c.me} onPause={c.pause} />
      <TopicBar c={c} />
      <P>Most arguments are a loop you both get caught in. Here is yours, in your own words:</P>
      <Card label={`When it comes up, ${names.A} tends to`}><P style={{ fontWeight: '600' }}>{tendsTo(shared.A.pattern)}</P></Card>
      <Text style={{ textAlign: 'center', fontSize: 22, color: colors.accent }}>{'\u21c4'}</Text>
      <Card label={`and ${names.B} tends to`}><P style={{ fontWeight: '600' }}>{tendsTo(shared.B.pattern)}</P></Card>
      <P>Neither of you is the problem. The loop is. Give it a name you can both use, like {'\u201c'}the dishes spiral{'\u201d'}.</P>
      {c.sh.patternOk[c.role]
        ? <Waiting text={`Waiting for ${c.them}.`} />
        : <Button label={'That\u2019s us'} onPress={() => c.act({ type: 'patternOk' })} />}
      <Why k="pattern" />
    </>
  );
}

function Agree({ c }: { c: Ctx }) {
  const [text, setText] = useState('');
  const done = c.sh.agreed[c.role];
  return (
    <>
      <Header title="One small step" step="Step 5 of 6" who={c.me} onPause={c.pause} />
      <TopicBar c={c} />
      <P>What{'\u2019'}s one small thing <B>you</B> will try this week?</P>
      {done ? (
        <>
          <Card><P>{c.sh.agreements[c.role]}</P></Card>
          <Waiting text={`Waiting for ${c.them}.`} />
        </>
      ) : (
        <>
          <Field multiline label={'I will\u2026'} value={text} onChange={setText} placeholder="e.g. wash up straight after dinner on weeknights" />
          <SupportNote texts={[text]} />
          <Button label="Add my step" disabled={!text.trim()} onPress={() => c.act({ type: 'agree', text })} />
        </>
      )}
      <Why k="agree" />
    </>
  );
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function Timeout({ c }: { c: Ctx }) {
  const t = c.sh.timeout!;
  const now = useNow();
  const left = Math.max(0, Math.round((t.until - now) / 1000));
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const back = new Date(t.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return (
    <>
      <Header title="Taking a break" who={c.me} />
      <View style={st.timeoutBox}>
        <P style={{ textAlign: 'center' }}>{t.by === c.role ? 'You' : c.sh.names[t.by]} called a break. That{'\u2019'}s a good call, not a failure.</P>
        <Text style={st.countdown}>{clock}</Text>
        <Small style={{ textAlign: 'center', color: colors.ink }}>Back together at {back}</Small>
      </View>
      <Bullets items={['Go to separate spaces.', 'Do something calming: a walk, slow breathing, music.', 'Avoid replaying the argument in your head.']} />
      {t.back[c.role]
        ? <Waiting text={`Waiting for ${c.them} to be ready.`} />
        : <Button kind={left > 0 ? 'secondary' : 'primary'} label={'I\u2019m calm and ready to come back'} onPress={() => c.act({ type: 'backFromTimeout' })} />}
      {backend.kind === 'demo'
        ? <Button kind="link" label="Skip the timer (demo only)" onPress={() => c.act({ type: 'skipTimer' })} />
        : null}
      <Why k="timeout" />
    </>
  );
}

function PauseSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (m: number) => void }) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={st.sheetBg} onPress={onClose}>
        <Pressable style={st.sheet} onPress={() => {}}>
          <Text style={{ fontSize: 17, fontWeight: '700' }}>Take a break?</Text>
          <P>Pick when you{'\u2019'}ll come back. Both phones will pause.</P>
          {TIMEOUT_CHOICES.map((m) => <Button key={m} kind="secondary" label={`${m} minutes`} onPress={() => onPick(m)} />)}
          <Button kind="link" label="Keep going" onPress={onClose} />
          <Small>{WHY.timeout}</Small>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ---------- after ----------

function DebriefScreen({ c }: { c: Ctx }) {
  const [d, setD] = useState(c.priv.debrief);
  const finish = async () => {
    await backend.savePrivate({ debrief: d });
    await backend.dispatch({ type: 'debriefDone' });
  };
  const scale = (key: 'feel' | 'heard', label: string) => (
    <View style={st.q}>
      <Text style={kit.small}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${label} ${n}`} accessibilityState={{ selected: d[key] === n }}
            onPress={() => setD({ ...d, [key]: n })} style={[st.scale, d[key] === n && st.scaleOn]}>
            <Text style={{ fontWeight: '700', color: d[key] === n ? '#fff' : colors.ink }}>{n}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <Small>Not at all</Small><Small>Very</Small>
      </View>
    </View>
  );
  return (
    <>
      <Header title="Private debrief" step="Step 6 of 6" who={c.me} />
      <Banner>Only you see your ratings.</Banner>
      {scale('feel', 'How okay do you feel after that conversation?')}
      {scale('heard', 'How heard did you feel?')}
      <Field multiline label="Anything you want to remember? (private)" value={d.note} onChange={(v) => setD({ ...d, note: v })} />
      <Button label="Finish" disabled={!d.feel || !d.heard} onPress={() => run(finish())} />
      <Why k="debrief" />
    </>
  );
}

function Summary({ c }: { c: Ctx }) {
  const d = c.priv.debrief;
  const hard = d.feel <= 2 || d.heard <= 2;
  const inThree = new Date(Date.now() + 3 * 86_400_000).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });
  const nudges = [
    { icon: '\u23f0', title: `Check-in on ${inThree}`, text: 'Take 5 minutes together to see how your small steps are going. Put it in your calendar now: Bothways doesn\u2019t send reminders yet.' },
    { icon: '\u2600\ufe0f', title: 'Daily goodwill', text: `Each evening: tell ${c.them} one thing you noticed and appreciated.` },
    ...(hard ? [{ icon: '\ud83e\udd1d', title: 'That one was hard', text: 'You don\u2019t have to fix it tonight. If talks like this keep going badly, a couples counsellor can help. Support lines are under Support and settings.' }] : []),
  ];
  const { names, agreements } = c.sh;
  return (
    <>
      <Header title={hard ? 'You got to the end' : 'Nice work, both of you'} who={c.me} />
      <P>You talked about <B>{c.sh.topic.text}</B>{hard ? '. It\u2019s okay if it doesn\u2019t feel finished.' : ', and you each had a turn to be heard.'}</P>
      <Card label="Your small steps this week">
        <P><B>{names.A}:</B> {agreements.A}</P>
        <P><B>{names.B}:</B> {agreements.B}</P>
      </Card>
      {c.sh.parked.length ? (
        <Card label="Parked for another conversation">
          {c.sh.parked.map((t) => <P key={t}>{'\u2022  '}{t}</P>)}
        </Card>
      ) : null}
      <Text style={{ fontWeight: '700', fontSize: 16, marginTop: 12, marginBottom: 6 }}>Coming up</Text>
      {nudges.map((n) => (
        <View key={n.title} style={st.nudge}>
          <Text style={{ fontSize: 22 }}>{n.icon}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700' }}>{n.title}</Text>
            <Small>{n.text}</Small>
          </View>
        </View>
      ))}
      {!c.sh.debriefDone[other(c.role)] ? <Small>{c.them} is still doing their debrief.</Small> : null}
      <Button kind="secondary" label="Start another conversation" onPress={() => c.act({ type: 'newTalk' })} />
      <SavePhoneCard />
    </>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingBottom: 48 },
  hero: { fontSize: 28, fontWeight: '800', color: colors.brand, marginTop: 24 },
  error: { color: colors.danger, marginTop: 8 },
  ok: { color: colors.brand, fontWeight: '600' },
  code: { fontSize: 34, letterSpacing: 8, fontWeight: '800', textAlign: 'center', backgroundColor: '#fff', borderWidth: 2, borderStyle: 'dashed', borderColor: colors.brand, borderRadius: 14, padding: 18, marginVertical: 14, color: colors.ink },
  q: { paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line },
  resource: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, marginVertical: 4 },
  call: { backgroundColor: colors.brand, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10 },
  pill: { borderWidth: 1, borderColor: colors.brand, color: colors.brand, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontWeight: '700', marginVertical: 10, backgroundColor: '#fff', overflow: 'hidden' },
  preview: { backgroundColor: '#fff', borderLeftWidth: 4, borderColor: colors.brand, borderRadius: 8, padding: 12, marginVertical: 10 },
  floor: { padding: 12, borderRadius: 12, backgroundColor: '#eee', alignItems: 'center', marginBottom: 8 },
  floorText: { fontWeight: '700', fontSize: 16, color: colors.ink },
  timeoutBox: { backgroundColor: colors.warm, borderRadius: 14, padding: 16, marginVertical: 10 },
  countdown: { fontSize: 48, fontWeight: '800', color: colors.accent, textAlign: 'center', marginVertical: 6 },
  sheetBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 32 },
  scale: { flex: 1, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 10, backgroundColor: '#fff' },
  scaleOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  section: { fontWeight: '700', fontSize: 16, color: colors.ink, marginTop: 22, marginBottom: 6 },
  rephrase: { backgroundColor: colors.hint, borderRadius: 10, padding: 10, marginVertical: 6 },
  topicBar: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 10 },
  nudge: { flexDirection: 'row', gap: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, marginBottom: 8 },
});
