/* Pure conversation logic, shared by the demo backend and the Supabase backend.
 *
 * State is split in two:
 *  - SharedState: one JSON document per couple that both phones can read.
 *    It must never hold a partner's private answers.
 *  - PrivateState: one per person, readable only by its owner (safety
 *    answers, prep notes, debrief ratings).
 */
import { SAFETY_QUESTIONS, type SafetyAnswer } from './content';

export type Role = 'A' | 'B';
export type Pair<T> = Record<Role, T>;
export type Phase = null | 'appreciate' | 'floor' | 'pattern' | 'agree' | 'done';
export type FloorStep = 'speak' | 'paraphrase' | 'confirm' | 'consider';

export type SharedState = {
  code: string;
  joined: boolean;
  names: Pair<string>;
  // Server-owned: set only by the check-in functions, never by clients.
  checkinDone: Pair<boolean>;
  jointLocked: boolean;
  // Step 3: each partner names the problem as they see it (shared with the other).
  problems: Pair<string>;
  problemDone: Pair<boolean>;
  topic: { text: string; by: Role | null; accepted: boolean };
  prepDone: Pair<boolean>;
  // What each partner chose to share from their prep.
  shared: Pair<{ pattern: string; appreciate: string }>;
  ready: Pair<boolean>;
  phase: Phase;
  thanked: Pair<boolean>;
  turnIndex: 0 | 1;
  step: FloorStep;
  paraphrase: string;
  validation: string;
  tries: number;
  // Side issues set aside so the talk sticks to one topic.
  parked: string[];
  // Latest repair phrase either partner tapped during the talk.
  repair: null | { by: Role; text: string; at: number };
  patternOk: Pair<boolean>;
  agreements: Pair<string>;
  agreed: Pair<boolean>;
  timeout: null | { by: Role; until: number; back: Pair<boolean> };
  debriefDone: Pair<boolean>;
};

export type Prep = {
  fact: string;       // observation: what happened, without judgement
  feel: string;       // feeling
  need: string;       // what matters underneath
  request: string;    // a specific, doable ask
  fear: string;       // the softer worry underneath (optional)
  pattern: string;    // what I tend to do when this comes up (shared)
  appreciate: string; // one thing I appreciate (shared)
};
export type Debrief = { feel: number; heard: number; note: string };

export type PrivateState = {
  safetyResult: null | 'clear' | 'flag';
  prep: Prep;
  debrief: Debrief;
};

export type Action =
  | { type: 'submitProblem'; text: string }
  | { type: 'editProblem' }
  | { type: 'pickTopic'; text: string }
  | { type: 'acceptTopic' }
  | { type: 'withdrawTopic' }
  | { type: 'prepDone'; pattern: string; appreciate: string }
  | { type: 'editPrep' }
  | { type: 'ready' }
  | { type: 'thank' }
  | { type: 'spoke' }
  | { type: 'submitParaphrase'; paraphrase: string; validation: string }
  | { type: 'confirmYes' }
  | { type: 'confirmNo' }
  | { type: 'repair'; text: string }
  | { type: 'considered' }
  | { type: 'park'; text: string }
  | { type: 'patternOk' }
  | { type: 'agree'; text: string }
  | { type: 'startTimeout'; minutes: number }
  | { type: 'backFromTimeout' }
  | { type: 'skipTimer' }
  | { type: 'debriefDone' }
  | { type: 'newTalk' };

const pair = <T,>(v: T): Pair<T> => ({ A: v, B: v });
export const other = (r: Role): Role => (r === 'A' ? 'B' : 'A');
export const speakerOf = (s: SharedState): Role => (s.turnIndex === 0 ? 'A' : 'B');

export const emptyPrep = (): Prep => ({ fact: '', feel: '', need: '', request: '', fear: '', pattern: '', appreciate: '' });
export const emptyPrivate = (): PrivateState => ({
  safetyResult: null,
  prep: emptyPrep(),
  debrief: { feel: 0, heard: 0, note: '' },
});

function conversationReset(): Pick<
  SharedState,
  'problems' | 'problemDone' | 'topic' | 'prepDone' | 'shared' | 'ready' | 'phase' | 'thanked' | 'turnIndex' |
  'step' | 'paraphrase' | 'validation' | 'tries' | 'parked' | 'repair' | 'patternOk' | 'agreements' | 'agreed' | 'timeout' | 'debriefDone'
> {
  return {
    problems: pair(''),
    problemDone: pair(false),
    topic: { text: '', by: null, accepted: false },
    prepDone: pair(false),
    shared: { A: { pattern: '', appreciate: '' }, B: { pattern: '', appreciate: '' } },
    ready: pair(false),
    phase: null,
    thanked: pair(false),
    turnIndex: 0,
    step: 'speak',
    paraphrase: '',
    validation: '',
    tries: 0,
    parked: [],
    repair: null,
    patternOk: pair(false),
    agreements: pair(''),
    agreed: pair(false),
    timeout: null,
    debriefDone: pair(false),
  };
}

export function initialShared(code: string, nameA: string): SharedState {
  return {
    code,
    joined: false,
    names: { A: nameA, B: '' },
    checkinDone: pair(false),
    jointLocked: false,
    ...conversationReset(),
  };
}

/** Mirrors the server rule in submit_checkin(). "Prefer not to say" counts as a flag. */
export function isFlagged(answers: Record<string, SafetyAnswer | undefined>): boolean {
  return SAFETY_QUESTIONS.some((q) => answers[q.id] === 'skip' || answers[q.id] === q.flagOn);
}

const clean = (v: string | undefined, prefix: RegExp) => (v ?? '').trim().replace(prefix, '').replace(/[.?!\s]+$/, '');

/**
 * A gentle opener in four parts: what happened, how I feel, what matters to
 * me, and a specific request. Combines the "soft start-up" from Gottman's
 * research with Rosenberg's observation / feeling / need / request.
 */
export function softStartup(p: Partial<Pick<Prep, 'fact' | 'feel' | 'need' | 'request'>>): string {
  const fact = clean(p.fact, /^(when|about)\s+/i);
  const feel = clean(p.feel, /^i feel\s+/i);
  const need = clean(p.need, /^(because\s+)?i need\s+/i);
  const request = clean(p.request, /^(would you be willing to|could you|can you|please)\s+/i);
  const parts: string[] = [];
  if (fact && feel) parts.push(`When ${fact}, I feel ${feel}.`);
  else if (feel) parts.push(`I feel ${feel}.`);
  else if (fact) parts.push(`When ${fact}, I notice it affects me.`);
  if (need) parts.push(`What matters to me is ${need}.`);
  if (request) parts.push(`Would you be willing to ${request}?`);
  return parts.join(' ');
}

/** Words that tend to turn a complaint into criticism (Gottman's research). */
const HARSH = /\b(always|never|you're so|you\u2019re so|you are so|you're such|you\u2019re such|you are such|lazy|selfish|useless|pathetic|whatever)\b/i;
export function harshWords(text: string): string | null {
  const m = text.match(HARSH);
  return m ? m[0] : null;
}

/**
 * A gentler rewording for the most common harsh patterns. Deterministic and
 * deliberately modest: it softens absolutes and turns "you're so..." labels
 * into a statement about the speaker. The person always reviews the result.
 */
export function rephrase(text: string): string {
  let out = text;
  out = out.replace(/\balways\b/gi, (m) => (m[0] === 'A' ? 'Often' : 'often'));
  out = out.replace(/\bnever\b/gi, (m) => (m[0] === 'N' ? 'Rarely' : 'rarely'));
  out = out.replace(/\b(you're|you\u2019re|you are) (so|such an?) ([\w-]+)( person| man| woman| partner)?/gi, 'I feel frustrated when it seems like you\u2019re $3');
  const labels: Record<string, string> = {
    lazy: 'not pulling your weight', selfish: 'not thinking of me', useless: 'not helping', pathetic: 'not trying',
  };
  out = out.replace(/\b(lazy|selfish|useless|pathetic)\b/gi, (m) => labels[m.toLowerCase()]);
  out = out.replace(/\bwhatever\b/gi, 'I need a moment');
  return out;
}

/** Short phrases either partner can tap to de-escalate (Gottman's "repair attempts"). */
export const REPAIRS = [
  'Let me try that again.',
  'I\u2019m feeling defensive. Can you say that more gently?',
  'I see your point.',
  'We\u2019re on the same team.',
  'Can we slow down a little?',
];

const inSession = (s: SharedState) => s.phase !== null && s.phase !== 'done';

/**
 * Apply one partner's action to the shared state. Returns a new object, or the
 * same object when the action isn't allowed for this partner right now.
 */
export function reduce(s: SharedState, role: Role, a: Action, now = Date.now()): SharedState {
  const n: SharedState = JSON.parse(JSON.stringify(s));
  const me = role;
  const speaker = speakerOf(s);
  const both = (p: Pair<boolean>) => p.A && p.B;

  // Nothing joint happens while either check-in is unfinished or the couple is locked.
  const jointOpen = s.joined && both(s.checkinDone) && !s.jointLocked;
  if (!jointOpen) return s;
  // While paused, only timeout actions are allowed.
  if (s.timeout && !['backFromTimeout', 'skipTimer'].includes(a.type)) return s;

  switch (a.type) {
    case 'submitProblem':
      if (s.topic.text || !a.text.trim()) return s;
      n.problems[me] = a.text.trim().slice(0, 300);
      n.problemDone[me] = true;
      return n;
    case 'editProblem':
      if (s.topic.text) return s;
      n.problemDone[me] = false;
      return n;
    case 'pickTopic':
      if (!both(s.problemDone) || s.topic.accepted || !a.text.trim()) return s;
      n.topic = { text: a.text.trim().slice(0, 120), by: me, accepted: false };
      return n;
    case 'acceptTopic':
      if (!s.topic.text || s.topic.by === me || s.topic.accepted) return s;
      n.topic.accepted = true;
      return n;
    case 'withdrawTopic':
      if (s.topic.accepted) return s;
      n.topic = { text: '', by: null, accepted: false };
      return n;
    case 'prepDone':
      if (!s.topic.accepted || s.phase) return s;
      n.prepDone[me] = true;
      n.shared[me] = { pattern: a.pattern.slice(0, 500), appreciate: a.appreciate.slice(0, 500) };
      return n;
    case 'editPrep':
      if (s.phase) return s;
      n.prepDone[me] = false;
      n.ready[me] = false;
      return n;
    case 'ready':
      if (!both(s.prepDone) || s.phase) return s;
      n.ready[me] = true;
      if (both(n.ready)) n.phase = 'appreciate';
      return n;
    case 'thank':
      if (s.phase !== 'appreciate') return s;
      n.thanked[me] = true;
      if (both(n.thanked)) n.phase = 'floor';
      return n;
    case 'spoke':
      if (s.phase !== 'floor' || s.step !== 'speak' || me !== speaker) return s;
      n.step = 'paraphrase';
      return n;
    case 'submitParaphrase':
      if (s.phase !== 'floor' || s.step !== 'paraphrase' || me === speaker || !a.paraphrase.trim()) return s;
      n.paraphrase = a.paraphrase.trim().slice(0, 1000);
      n.validation = a.validation.trim().slice(0, 1000);
      n.step = 'confirm';
      return n;
    case 'confirmNo':
      if (s.phase !== 'floor' || s.step !== 'confirm' || me !== speaker) return s;
      n.tries += 1;
      n.step = 'speak';
      n.paraphrase = '';
      n.validation = '';
      return n;
    case 'repair':
      if (!inSession(s) || !REPAIRS.includes(a.text)) return s;
      n.repair = { by: me, text: a.text, at: now };
      return n;
    case 'confirmYes':
      if (s.phase !== 'floor' || s.step !== 'confirm' || me !== speaker) return s;
      n.paraphrase = '';
      n.validation = '';
      n.tries = 0;
      n.step = 'consider';
      return n;
    case 'considered':
      // The listener takes a moment with the speaker's view before replying.
      if (s.phase !== 'floor' || s.step !== 'consider' || me === speaker) return s;
      n.step = 'speak';
      n.repair = null;
      if (s.turnIndex === 0) n.turnIndex = 1;
      else n.phase = 'pattern';
      return n;
    case 'park': {
      const text = a.text.trim().slice(0, 200);
      if (!inSession(s) || !text || s.parked.length >= 10) return s;
      n.parked.push(text);
      return n;
    }
    case 'patternOk':
      if (s.phase !== 'pattern') return s;
      n.patternOk[me] = true;
      if (both(n.patternOk)) n.phase = 'agree';
      return n;
    case 'agree':
      if (s.phase !== 'agree' || !a.text.trim()) return s;
      n.agreements[me] = a.text.trim().slice(0, 300);
      n.agreed[me] = true;
      if (both(n.agreed)) n.phase = 'done';
      return n;
    case 'startTimeout': {
      if (!inSession(s) || s.timeout) return s;
      const minutes = Math.max(20, Math.min(120, Math.round(a.minutes)));
      n.timeout = { by: me, until: now + minutes * 60_000, back: pair(false) };
      return n;
    }
    case 'skipTimer':
      if (!s.timeout) return s;
      n.timeout!.until = now;
      return n;
    case 'backFromTimeout':
      if (!s.timeout) return s;
      n.timeout!.back[me] = true;
      if (both(n.timeout!.back)) n.timeout = null;
      return n;
    case 'debriefDone':
      if (s.phase !== 'done') return s;
      n.debriefDone[me] = true;
      return n;
    case 'newTalk':
      if (s.phase !== 'done') return s;
      return { ...n, ...conversationReset(), parked: s.parked }; // parked topics carry over
  }
}

export type Screen =
  | 'welcome' | 'join' | 'invite' | 'safety' | 'support' | 'locked' | 'waitPartner'
  | 'problem' | 'waitProblem' | 'topic' | 'waitTopic' | 'acceptTopic' | 'prep' | 'waitPrep' | 'ready'
  | 'timeout' | 'appreciate' | 'floor' | 'pattern' | 'agree' | 'debrief' | 'summary';

/** Which screen a phone shows. `shared` is null until the person has joined a couple. */
export function screenFor(
  shared: SharedState | null,
  priv: PrivateState,
  role: Role | null,
  ui: { inviteSeen: boolean; joining: boolean },
): Screen {
  if (!shared || !role) return ui.joining ? 'join' : 'welcome';
  const me = role;
  const them = other(role);
  if (role === 'A' && !ui.inviteSeen && !shared.checkinDone.A) return 'invite';
  if (!priv.safetyResult) return 'safety';
  if (priv.safetyResult === 'flag') return 'support';
  if (shared.jointLocked) return 'locked';
  if (!shared.joined || !shared.checkinDone[them]) return 'waitPartner';
  if (!shared.topic.text) {
    if (!shared.problemDone[me]) return 'problem';
    if (!shared.problemDone[them]) return 'waitProblem';
    return 'topic';
  }
  if (!shared.topic.accepted) return shared.topic.by === me ? 'waitTopic' : 'acceptTopic';
  if (!shared.prepDone[me]) return 'prep';
  if (!shared.phase) return shared.prepDone[them] ? 'ready' : 'waitPrep';
  if (shared.timeout) return 'timeout';
  if (shared.phase === 'appreciate') return 'appreciate';
  if (shared.phase === 'floor') return 'floor';
  if (shared.phase === 'pattern') return 'pattern';
  if (shared.phase === 'agree') return 'agree';
  if (!shared.debriefDone[me]) return 'debrief';
  return 'summary';
}

export function makeCode(rand: () => number = Math.random): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(rand() * chars.length)];
  return out;
}
