/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  type Action, type Role, type SharedState,
  REPAIRS, emptyPrivate, harshWords, rephrase, initialShared, isFlagged, reduce, screenFor, softStartup,
} from './logic';

function openCouple(): SharedState {
  const s = initialShared('ABC234', 'Sam');
  s.joined = true;
  s.names.B = 'Alex';
  s.checkinDone = { A: true, B: true };
  return s;
}

const problems: [Role, Action][] = [
  ['A', { type: 'submitProblem', text: 'Dishes pile up overnight' }],
  ['B', { type: 'submitProblem', text: 'I get reminders the moment I sit down' }],
];

function run(s: SharedState, steps: [Role, Action][]): SharedState {
  return steps.reduce((acc, [r, a]) => reduce(acc, r, a, 1_000), s);
}

test('flags any concerning answer, and "prefer not to say"', () => {
  const safe = { hurt: 'no', afraid: 'no', threaten: 'no', control: 'no', pressure: 'no', speak: 'yes' } as const;
  assert.equal(isFlagged(safe), false);
  assert.equal(isFlagged({ ...safe, afraid: 'yes' }), true);
  assert.equal(isFlagged({ ...safe, speak: 'no' }), true);
  assert.equal(isFlagged({ ...safe, control: 'skip' }), true);
});

test('builds a gentle opener: observation, feeling, need, request', () => {
  assert.equal(
    softStartup({ fact: 'the dishes are left overnight', feel: 'tired', need: 'feeling like a team', request: 'clear up with me after dinner' }),
    'When the dishes are left overnight, I feel tired. What matters to me is feeling like a team. Would you be willing to clear up with me after dinner?',
  );
  assert.equal(softStartup({ feel: 'I feel hurt.', request: 'Could you text me if you\u2019re late?' }),
    'I feel hurt. Would you be willing to text me if you\u2019re late?');
  assert.equal(softStartup({}), '');
});

test('rephrases common harsh patterns', () => {
  assert.equal(rephrase('You never let me relax'), 'You rarely let me relax');
  assert.equal(rephrase('You always leave the dishes'), 'You often leave the dishes');
  assert.equal(rephrase('You are such a selfish person'), 'I feel frustrated when it seems like you\u2019re not thinking of me');
  assert.equal(harshWords(rephrase('You\u2019re so lazy about chores')), null);
});

test('spots words that turn a complaint into criticism', () => {
  assert.equal(harshWords('You never help with the dishes'), 'never');
  assert.equal(harshWords('The dishes were left overnight'), null);
});

test('nothing joint happens until both check-ins are done and the couple is not locked', () => {
  const s = openCouple();
  s.checkinDone.B = false;
  assert.equal(reduce(s, 'A', { type: 'pickTopic', text: 'Dishes' }), s);
  const locked = { ...openCouple(), jointLocked: true };
  assert.equal(reduce(locked, 'A', { type: 'pickTopic', text: 'Dishes' }), locked);
});

test('full conversation runs from topic to done', () => {
  const s = run(openCouple(), [
    ['A', { type: 'pickTopic', text: 'Dishes' }], // ignored until both have named the problem
    ...problems,
    ['A', { type: 'pickTopic', text: 'Dishes' }],
    ['A', { type: 'acceptTopic' }], // proposer can't accept own topic
    ['B', { type: 'acceptTopic' }],
    ['A', { type: 'prepDone', pattern: 'go quiet', appreciate: 'your humour' }],
    ['B', { type: 'prepDone', pattern: 'get defensive', appreciate: 'your care' }],
    ['A', { type: 'ready' }],
    ['B', { type: 'ready' }],
    ['A', { type: 'thank' }],
    ['B', { type: 'thank' }],
    ['B', { type: 'spoke' }], // not the speaker: ignored
    ['B', { type: 'repair', text: REPAIRS[0] }],
    ['B', { type: 'repair', text: 'made-up phrase' }], // only the listed phrases
    ['A', { type: 'spoke' }],
    ['A', { type: 'submitParaphrase', paraphrase: 'x', validation: '' }], // speaker can't paraphrase
    ['B', { type: 'submitParaphrase', paraphrase: 'You feel tired', validation: '' }],
    ['A', { type: 'confirmNo' }],
    ['A', { type: 'spoke' }],
    ['B', { type: 'submitParaphrase', paraphrase: 'You feel tired and unseen', validation: 'you work late' }],
    ['A', { type: 'confirmYes' }],
    ['B', { type: 'spoke' }], // not yet: B must consider A's view first
    ['A', { type: 'considered' }], // only the listener considers
    ['B', { type: 'park', text: 'Who books the holidays' }],
    ['B', { type: 'considered' }],
    ['B', { type: 'spoke' }],
    ['A', { type: 'submitParaphrase', paraphrase: 'You feel nagged', validation: '' }],
    ['B', { type: 'confirmYes' }],
    ['A', { type: 'considered' }],
    ['A', { type: 'patternOk' }],
    ['B', { type: 'patternOk' }],
    ['A', { type: 'agree', text: 'Say it early' }],
    ['B', { type: 'agree', text: 'Dishes by 8pm' }],
  ]);
  assert.equal(s.topic.accepted, true);
  assert.equal(s.phase, 'done');
  assert.deepEqual(s.agreements, { A: 'Say it early', B: 'Dishes by 8pm' });
  assert.equal(s.shared.B.pattern, 'get defensive');
  assert.deepEqual(s.problems, { A: 'Dishes pile up overnight', B: 'I get reminders the moment I sit down' });
  assert.equal(s.repair, null, 'repair clears when the turn moves on');
  assert.deepEqual(s.parked, ['Who books the holidays']);
  assert.deepEqual(reduce(s, 'A', { type: 'newTalk' }).parked, ['Who books the holidays'], 'parked topics carry over');
});

test('timeout pauses everything until both partners come back', () => {
  let s = run(openCouple(), [
    ...problems,
    ['A', { type: 'pickTopic', text: 'Dishes' }],
    ['B', { type: 'acceptTopic' }],
    ['A', { type: 'prepDone', pattern: '', appreciate: '' }],
    ['B', { type: 'prepDone', pattern: '', appreciate: '' }],
    ['A', { type: 'ready' }],
    ['B', { type: 'ready' }],
    ['B', { type: 'startTimeout', minutes: 5 }],
  ]);
  assert.equal(s.timeout?.by, 'B');
  assert.equal(s.timeout?.until, 1_000 + 20 * 60_000, 'minimum break is 20 minutes');
  assert.equal(reduce(s, 'A', { type: 'thank' }), s, 'blocked while paused');
  s = run(s, [['A', { type: 'backFromTimeout' }]]);
  assert.ok(s.timeout);
  s = run(s, [['B', { type: 'backFromTimeout' }]]);
  assert.equal(s.timeout, null);
});

test('screens: flagged partner sees support, the other sees a neutral lock', () => {
  const s = { ...openCouple(), jointLocked: true };
  const flagged = { ...emptyPrivate(), safetyResult: 'flag' as const };
  const clear = { ...emptyPrivate(), safetyResult: 'clear' as const };
  const ui = { inviteSeen: true, joining: false };
  assert.equal(screenFor(s, flagged, 'B', ui), 'support');
  assert.equal(screenFor(s, clear, 'A', ui), 'locked');
  assert.equal(screenFor(null, emptyPrivate(), null, ui), 'welcome');
  const open = openCouple();
  assert.equal(screenFor(open, clear, 'A', ui), 'problem');
  assert.equal(screenFor(reduce(open, 'A', { type: 'submitProblem', text: 'x' }), clear, 'A', ui), 'waitProblem');
});

test('shared state never carries private prep fields', () => {
  const s = run(openCouple(), [
    ...problems,
    ['A', { type: 'pickTopic', text: 'Dishes' }],
    ['B', { type: 'acceptTopic' }],
    ['A', { type: 'prepDone', pattern: 'p', appreciate: 'a' }],
  ]);
  const json = JSON.stringify(s);
  for (const key of ['"fact"', '"feel"', '"need"', '"request"', '"fear"', '"safety"', '"heard"']) {
    assert.ok(!json.includes(key), `shared state leaked ${key}`);
  }
});

test('normalises Australian phone numbers', async () => {
  const { normalisePhone } = await import('./phone');
  assert.equal(normalisePhone('0412 345 678'), '+61412345678');
  assert.equal(normalisePhone('+61 412 345 678'), '+61412345678');
  assert.equal(normalisePhone('61412345678'), '+61412345678');
});
