/* Wording help: spots language that tends to land as an attack, and helps the
 * person say it themselves as "what happened, how I felt". It never guesses at
 * a rewrite: swapping one word ("never" to "rarely") keeps the blame, and only
 * the writer knows what happened and how it felt. Pure functions, no network.
 */

export type WordingIssue = { kind: 'insult' | 'absolute' | 'list' | 'blame'; word: string };

const APOS = `['\u2019]`;
const INSULT = /\b(selfish|lazy|useless|pathetic|crazy|psycho|idiot|stupid|moron|loser|prick|bitch|dickhead|asshole|arsehole|irresponsible|childish|immature|narcissist(?:ic)?)\b/i;
const LABEL = new RegExp(`\\b(you(?:${APOS}re| are) (?:so|such an?))\\b`, 'i');
const ABOUT_SELF = new RegExp(`\\b(i${APOS}?m|i am|i feel|i felt|me feel|i look)(\\s+\\w+){0,2}\\s*$`, 'i');
// Only when it's about someone else: "I'm always the bad guy" isn't an attack.
const ABSOLUTE = /\b(?:you|he|she|they|your \w+)\b[^.!?;]{0,30}?\b(always|never)\b/i;
const STARTS_WITH_THEM = /^\s*(you(?!\s+and\s+(?:i|me)\b)|your \w+|he|she|they)\b/i;
const THE_PROBLEM = new RegExp(`\\b(?:you|he|she|they)(?:${APOS}?(?:s|re)| is| are) the (?:one|problem)\\b`, 'i');

/** Insults and absolutes. Use on any field, including plain descriptions of what happened. */
export function harshWording(text: string): WordingIssue | null {
  const label = text.match(LABEL);
  if (label) return { kind: 'insult', word: label[1] };
  const insult = text.match(INSULT);
  if (insult && !ABOUT_SELF.test(text.slice(0, insult.index))) return { kind: 'insult', word: insult[0] };
  const absolute = text.match(ABSOLUTE);
  return absolute ? { kind: 'absolute', word: absolute[1] } : null;
}

/** For the problem statement, which the partner reads: also catches lists and blame with no harsh word in it. */
export function problemWording(text: string): WordingIssue | null {
  const harsh = harshWording(text);
  if (harsh) return harsh;
  if (text.length > 160 && (text.match(/,/g) ?? []).length >= 3) return { kind: 'list', word: '' };
  const blame = text.match(STARTS_WITH_THEM) ?? text.match(THE_PROBLEM);
  return blame ? { kind: 'blame', word: blame[0].trim() } : null;
}

export function wordingAdvice(issue: WordingIssue, them: string): string {
  switch (issue.kind) {
    case 'insult': return `\u201c${issue.word}\u201d is about who ${them} is, not what happened. It can land as an attack, and people stop listening when they feel attacked.`;
    case 'absolute': return `\u201c${issue.word}\u201d invites an argument about the exceptions. One real example is harder to dismiss.`;
    case 'list': return 'That\u2019s more than one problem, and it\u2019s hard to answer them all at once. Pick the one that matters most this week. You can park the others later.';
    case 'blame': return `This puts the focus on ${them}, so it may land as blame. Try what happened, and how it was for you.`;
  }
}

export const FEELINGS = ['hurt', 'lonely', 'tired', 'worried', 'unimportant', 'left out', 'overwhelmed', 'frustrated', 'embarrassed', 'sad'];

/** "I feel like you don't care" is a view of the partner, not a feeling. "Like your maid" is close enough to keep. */
export function isThoughtNotFeeling(feel: string): boolean {
  return /^\s*(i (feel|felt)\s+)?(like|that)\s+(you|he|she|they)\b/i.test(feel);
}

/** Add a tapped feeling to what's there; tapping again removes it. */
export function toggleFeeling(current: string, feeling: string): string {
  const now = isThoughtNotFeeling(current) ? '' : current.trim();
  const parts = now ? now.split(/\s+and\s+/i) : [];
  return (parts.includes(feeling) ? parts.filter((p) => p !== feeling) : [...parts, feeling]).join(' and ');
}

/** "Stop doing X" is hard to act on; "do Y" isn't. */
export function isStopRequest(request: string): boolean {
  return /^\s*((please|can you|could you|i want you to|i need you to)\s+)*(stop|quit|don['\u2019]?t)\b/i.test(request);
}

// ---------- building sentences ----------

const COMMON_START = /^(You|Your|You['\u2019]re|The|We|We['\u2019]re|My|Our|He|She|They|It|This|That|There|A|An|On|At|In|After|Before|Last|Yesterday|Today|To|Being|Having|Not|Some|Please|When|How|Just|Us|Feeling|Knowing)\b/;
const lowerFirst = (t: string) => (COMMON_START.test(t) ? t[0].toLowerCase() + t.slice(1) : t);
const upperFirst = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const tidy = (v: string | undefined) => (v ?? '').trim().replace(/[.?!,\s]+$/, '');

const PRESENT = /\b(is|are|am|do|does|don['\u2019]t|doesn['\u2019]t|keeps?|haven['\u2019]t|hasn['\u2019]t|every)\b/i;
const PAST = /\b(ate|slept|woke|spent|drove|lost|missed|was|were|did|didn['\u2019]t|had|hadn['\u2019]t|got|went|said|told|came|left|forgot|saw|gave|fell|sat|let|made|took|put|\w{2,}ed)\b/i;
const TIME_FIRST = /^(on|at|in|last|yesterday|today|this (morning|afternoon|evening|week|weekend|month)|after|before)\b/i;

/** "When X, I felt Y." Keeps the tense, and reads properly when the person starts with a time. */
export function whenIFelt(rawFact: string, rawFeel: string): string {
  const fact = lowerFirst(tidy(rawFact).replace(/^(when|about)\s+/i, ''));
  const feel = tidy(rawFeel).replace(/^i (feel|felt)\s+/i, '');
  const verb = PAST.test(fact) && !PRESENT.test(fact) ? 'felt' : 'feel';
  // Avoids "When you left when Mum arrived" and "When on Tuesday".
  const plain = TIME_FIRST.test(fact) || /\bwhen\b/i.test(fact);
  if (fact && feel) return plain ? `${upperFirst(fact)}, and I ${verb} ${feel}.` : `When ${fact}, I ${verb} ${feel}.`;
  if (feel) return `I feel ${feel}.`;
  if (fact) return plain ? `${upperFirst(fact)}, and it affected me.` : `When ${fact}, I notice it affects me.`;
  return '';
}

/** The rewording builder's result. Empty until there's an example and a feeling. */
export function buildProblem(happened: string, feel: string, hope: string): string {
  if (!tidy(happened) || !tidy(feel)) return '';
  const h = lowerFirst(tidy(hope).replace(/^(i was hoping for|for)\s+/i, ''));
  const wish = !h ? '' : ` I was hoping ${/^(we|to)\b/i.test(h) ? '' : 'for '}${h}.`;
  return whenIFelt(happened, feel) + wish;
}

export function needSentence(raw: string): string {
  const need = lowerFirst(tidy(raw).replace(/^(because\s+)?i (just |really )?(need|want)\s+/i, '')).replace(/^you to\s+/i, 'that you ');
  return need ? `What matters to me is ${need}.` : '';
}

export function requestSentence(raw: string): string {
  const request = lowerFirst(tidy(raw));
  if (!request) return '';
  if (/^(can|could|would|will|shall) (we|i)\b/i.test(request)) return `${upperFirst(request)}?`;
  const ask = request
    .replace(/^please\s+/i, '')
    .replace(/^(would you be willing to|(could|can|would|will) you( please)?|i(['\u2019]d| would) like you to|i (want|need) you to|for you to|you to|to)\s+/i, '')
    .replace(/^please\s+/i, '');
  return `Would you be willing to ${ask}?`;
}

// ---------- a neutral name for the topic ----------

const TOPIC_NAMES: [string, RegExp][] = [
  ['Sharing the housework', /\b(dish(es)?|clean(ing)?|wash(ing|ed)?|laundry|bins?|housework|chores?|tidy|mess|cook(ing)?|maid|around here)\b/gi],
  ['Phones when we\u2019re together', /\b(phones?|screens?|scrolling|instagram|texting)\b/gi],
  ['Money and spending', /(\$\s?\d+|\b(money|spending|spend money|bills?|savings?|debt|budget|afford|buy)\b)/gi],
  ['Time with family', /\b(mother|mum|mom|father|dad|in-laws|sister|brother|parents|family)\b/gi],
  ['Time with friends', /\b(friends?|mates?|pub|drinks|going out|goes out)\b/gi],
  ['Closeness and affection', /\b(touch|cuddle|cuddles|affection|sex|intimate|intimacy|kiss|hug|want me)\b/gi],
  ['Parenting together', /\b(kids?|children|parent(ing)?|bedtime|school|homework|their (dad|mum|mom)|bad guy)\b/gi],
  ['Work and home time', /\b(work|working|office|job|boss|overtime|late)\b/gi],
  ['How we talk to each other', /\b(talk(ing)?|listen(ing)?|yell(s|ing)?|shout(s|ing)?|ignore[sd]?|silent)\b/gi],
];

/** A neutral name, so one partner's complaint isn't pinned to both screens. Empty when nothing fits: the person names it. */
export function suggestTopicName(problem: string): string {
  let best = '';
  let score = 0;
  for (const [name, re] of TOPIC_NAMES) {
    const hits = (problem.match(re) ?? []).length;
    if (hits > score) { best = name; score = hits; }
  }
  return best;
}
