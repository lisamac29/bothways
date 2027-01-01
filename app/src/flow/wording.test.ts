/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { softStartup } from './logic';
import { soundsAfraid } from './support';
import {
  buildProblem, harshWording, isStopRequest, isThoughtNotFeeling, problemWording, suggestTopicName, toggleFeeling, whenIFelt,
} from './wording';

type Side = { problem: string; fact: string; feel: string; need: string; request: string; fear: string; reworded?: { happened: string; feelings: string[]; hope: string } };
type Scenario = { id: number; A: Side; B: Side };
const scenarios: Scenario[] = JSON.parse(readFileSync(new URL('../../e2e/scenarios.json', import.meta.url), 'utf8'));
const sides = scenarios.flatMap((s) => [{ at: `${s.id}A`, ...s.A }, { at: `${s.id}B`, ...s.B }]);

test('flags attacks, absolutes about the partner, lists and blame', () => {
  assert.equal(problemWording('You never let me relax')?.kind, 'absolute');
  assert.equal(problemWording('You\u2019re so lazy about chores')?.kind, 'insult');
  assert.equal(problemWording('She\u2019s the one with the problem')?.kind, 'blame');
  assert.equal(problemWording('Your mother treats our house like a hotel')?.kind, 'blame');
  assert.equal(problemWording(scenarios[8].A.problem)?.kind, 'list');
});

test('leaves fair wording alone', () => {
  for (const ok of [
    'The dishes were left overnight', 'I\u2019m always the bad guy', 'I feel stupid when we talk about money',
    'whatever I do somebody is angry with me', 'You and I keep missing each other', 'We never go out anymore',
  ]) assert.equal(problemWording(ok), null, ok);
  assert.equal(harshWording('you overruled bedtime on Saturday'), null, 'a plain description may name the partner');
});

test('in all ten scenarios, the reworded problem no longer lands as an attack', () => {
  for (const s of sides) {
    assert.equal(!!problemWording(s.problem), !!s.reworded, `${s.at} flagged`);
    if (!s.reworded) continue;
    const built = buildProblem(s.reworded.happened, s.reworded.feelings.join(' and '), s.reworded.hope);
    assert.equal(problemWording(built), null, `${s.at}: ${built}`);
  }
});

test('openers read as sentences in all ten scenarios', () => {
  for (const s of sides) {
    const o = softStartup(s);
    assert.doesNotMatch(o, /When (You|I got [^.]* when|on )|me is (I |you )|willing to (I|can|could|please) /, `${s.at}: ${o}`);
  }
  assert.equal(softStartup(scenarios[0].A), 'When you never clean up after dinner, I feel like your maid. What matters to me is to feel like we\'re a team. Would you be willing to do the dishes on weeknights?');
  assert.equal(whenIFelt('on Tuesday the phone was on the table', 'lonely'), 'On Tuesday the phone was on the table, and I felt lonely.');
  assert.equal(whenIFelt('you left the room when Mum arrived', 'torn'), 'You left the room when Mum arrived, and I felt torn.');
});

test('needs an example and a feeling before offering a rewording', () => {
  assert.equal(buildProblem('', 'hurt', ''), '');
  assert.equal(buildProblem('I ate alone', '', ''), '');
  assert.equal(buildProblem('I ate alone', 'hurt', 'us to eat together'), 'When I ate alone, I felt hurt. I was hoping for us to eat together.');
});

test('feelings, thoughts and requests', () => {
  assert.equal(isThoughtNotFeeling('I feel like you\u2019re not attracted to me'), true);
  assert.equal(isThoughtNotFeeling('like your maid'), false);
  assert.equal(toggleFeeling('hurt', 'tired'), 'hurt and tired');
  assert.equal(toggleFeeling('hurt and tired', 'hurt'), 'tired');
  assert.equal(toggleFeeling('that you don\u2019t care', 'hurt'), 'hurt');
  assert.equal(isStopRequest('stop putting your mates first'), true);
  assert.equal(isStopRequest('be home by six'), false);
});

test('topic names are neutral, and blank when nothing fits', () => {
  assert.equal(suggestTopicName(scenarios[0].A.problem), 'Sharing the housework');
  assert.equal(suggestTopicName(scenarios[7].B.problem), 'Parenting together');
  assert.equal(suggestTopicName('When I spent my birthday at home while you were at the pub, I felt hurt'), 'Time with friends');
  assert.equal(suggestTopicName('It feels off between us'), '');
});

test('support note: only the frightened partner\u2019s words match', () => {
  for (const s of sides) assert.equal(soundsAfraid(s.problem, s.fact, s.feel, s.need, s.fear), s.at === '10A', s.at);
});
