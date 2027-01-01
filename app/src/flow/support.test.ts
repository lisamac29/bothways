/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { soundsAfraid } from './support';

// Reviewers: add a phrase to one of these lists to check it.
const SHOW = [
  // reported by the clinician-review check
  'He choked me', 'He pushed me against the wall', 'You grabbed my arm', 'He forces me to have sex',
  'You control all the money', 'You threaten to leave with the kids', 'You hit me last night',
  // violence
  'Ryan hit me', 'He\u2019s hit me before', 'he keeps hitting me', 'She slapped me in the car', 'you strangled me', 'He hits the kids',
  'you shoved me', 'He threw me down the stairs', 'he held me down', 'He put his hands around my throat', 'you pulled my hair',
  'I got punched on Saturday', 'I was choked', 'he hurt me when he was drunk', 'You threw a plate at me', 'he punched a hole in the wall',
  'he kicked the door', 'she pulled a knife', 'He said he\u2019d kill me', 'he says he\u2019ll kill himself if I go', 'he beats me up', 'You hurt me',
  // threats, sex, control
  'He threatened me', 'she threatens to take the baby', 'you force yourself on me', 'he forced me', 'You pressure me into sex', 'he raped me',
  'He has sex with me even when I say no', 'he controls who I see', 'She controls me', 'you take my pay', 'You won\u2019t let me see my sister',
  'he doesnt let me have any money', 'I\u2019m not allowed to go out', 'He locked me in', 'he reads my messages', 'You track my location',
  'I have to ask him for money', 'you get angry if I go out without your permission',
  // fear
  'I\u2019m scared of him', 'im scared of you when you drink', 'You scare me', 'he scares me', 'Your temper frightens me', 'It scares me when you yell',
  'I\u2019m afraid of what he\u2019ll do', 'I\u2019m afraid to tell him I\u2019m going out', 'I don\u2019t feel safe', 'I feel unsafe at home',
];

const DONT_SHOW = [
  'I\u2019m afraid of losing you', 'I\u2019m scared of you leaving me', 'afraid of being alone', 'I\u2019m scared we\u2019ll break up', 'It scares me that we don\u2019t talk',
  'I\u2019m scared to tell you how much this matters', 'that hit me hard', 'It hit me that we never talk', 'You push me away', 'She pushed me to apply for the job',
  'You hurt me when you forgot my birthday', 'it hurt me that you laughed', 'He has never hit me', 'you didn\u2019t hit me', 'I grabbed my phone', 'You get cross when I\u2019m checking my phone',
  'I checked my phone at dinner', 'You control the remote', 'I feel controlled', 'you forced me to choose between you and Mum', 'I smashed a glass by accident',
  'You never let me relax', 'You never help with the kids', 'you grab me a coffee', 'You kicked me out of the kitchen', 'We\u2019re behind on money',
  'I\u2019m not scared of you', 'I threatened to leave', 'I was hit with a bill', 'You always undermine me', 'You yelled at me in front of my friends', 'I can\u2019t sleep without checking my phone',
];

test('shows the note for violence, threats, coercion, control and fear', () => {
  assert.deepEqual(SHOW.filter((t) => !soundsAfraid(t)), []);
});

test('stays quiet for everyday hurt, and for fear of losing someone', () => {
  assert.deepEqual(DONT_SHOW.filter((t) => soundsAfraid(t)), []);
});

test('straight, curly and missing apostrophes all work', () => {
  for (const t of ['I dont feel safe', 'I don\'t feel safe', 'I don\u2019t feel safe']) assert.equal(soundsAfraid(t), true, t);
});

test('every screen checks for fear before it gives wording advice', () => {
  const flow = readFileSync(new URL('../screens/Flow.tsx', import.meta.url), 'utf8');
  for (const call of ['harshWording(', 'problemWording(', 'isStopRequest(p', 'isThoughtNotFeeling(p']) {
    for (const line of flow.split('\n').filter((l) => l.includes(call))) assert.match(line, /soundsAfraid\(text\) \? null|!afraid &&/, line);
  }
});
