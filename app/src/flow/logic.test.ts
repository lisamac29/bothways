/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  type Action, type Role, type SharedState,
  emptyPrivate, initialShared, isFlagged, reduce, screenFor, softStartup,
} from './logic';

function openCouple(): SharedState {
  const s = initialShared('ABC234', 'Sam');
  s.joined = true;
  s.names.B = 'Alex';
  s.checkinDone = { A: true, B: true };
  return s;
}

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

test('builds a softened start-up', () => {
  assert.equal(
    softStartup({ fact: 'the dishes left overnight', feel: 'tired', need: 'us to clear up together' }),
    'I feel tired about the dishes left overnight. I need us to clear up together.',
  );
  assert.equal(softStartup({ fact: '', feel: '', need: '' }), '');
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
    ['A', { type: 'spoke' }],
    ['A', { type: 'submitParaphrase', paraphrase: 'x', validation: '' }], // speaker can't paraphrase
    ['B', { type: 'submitParaphrase', paraphrase: 'You feel tired', validation: '' }],
    ['A', { type: 'confirmNo' }],
    ['A', { type: 'spoke' }],
    ['B', { type: 'submitParaphrase', paraphrase: 'You feel tired and unseen', validation: 'you work late' }],
    ['A', { type: 'confirmYes' }],
    ['B', { type: 'spoke' }],
    ['A', { type: 'submitParaphrase', paraphrase: 'You feel nagged', validation: '' }],
    ['B', { type: 'confirmYes' }],
    ['A', { type: 'patternOk' }],
    ['B', { type: 'patternOk' }],
    ['A', { type: 'agree', text: 'Say it early' }],
    ['B', { type: 'agree', text: 'Dishes by 8pm' }],
  ]);
  assert.equal(s.topic.accepted, true);
  assert.equal(s.phase, 'done');
  assert.deepEqual(s.agreements, { A: 'Say it early', B: 'Dishes by 8pm' });
  assert.equal(s.shared.B.pattern, 'get defensive');
});

test('timeout pauses everything until both partners come back', () => {
  let s = run(openCouple(), [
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
});

test('shared state never carries private prep fields', () => {
  const s = run(openCouple(), [
    ['A', { type: 'pickTopic', text: 'Dishes' }],
    ['B', { type: 'acceptTopic' }],
    ['A', { type: 'prepDone', pattern: 'p', appreciate: 'a' }],
  ]);
  const json = JSON.stringify(s);
  for (const key of ['"fact"', '"feel"', '"need"', '"safety"', '"heard"']) {
    assert.ok(!json.includes(key), `shared state leaked ${key}`);
  }
});
