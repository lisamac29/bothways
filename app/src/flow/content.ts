// All user-facing research notes, screening items and phone numbers live here
// so a clinical or legal reviewer can check them in one place.
//
// The flag rules in SAFETY_QUESTIONS must match `submit_checkin` in
// supabase/migrations/0001_init.sql, which makes the real decision server-side.

export type SafetyAnswer = 'yes' | 'no' | 'skip';

export type SafetyQuestion = { id: string; text: string; flagOn: 'yes' | 'no' };

// Modelled on the themes of common intimate partner violence screens
// (e.g. HITS: Hurt, Insult, Threaten, Scream) plus fear and coercive control.
// NOT a validated instrument: replace with a clinically reviewed screen
// before any real use.
export const SAFETY_QUESTIONS: SafetyQuestion[] = [
  { id: 'hurt', text: 'In the past 12 months, has your partner pushed, hit, slapped, choked or otherwise physically hurt you?', flagOn: 'yes' },
  { id: 'afraid', text: 'Do you ever feel afraid of your partner?', flagOn: 'yes' },
  { id: 'threaten', text: 'Does your partner threaten you, or yell in a way that scares you?', flagOn: 'yes' },
  { id: 'control', text: 'Does your partner control your money, your phone, or who you can see?', flagOn: 'yes' },
  { id: 'pressure', text: 'Has your partner ever forced or pressured you into sexual activity?', flagOn: 'yes' },
  { id: 'speak', text: 'Would you feel safe saying what you really think in a conversation with your partner?', flagOn: 'no' },
];

// Australian services (numbers checked December 2026).
export const RESOURCES = [
  { name: '1800RESPECT', detail: 'Domestic, family and sexual violence counselling, 24/7', phone: '1800 737 732' },
  { name: 'Emergency', detail: 'If you are in danger right now', phone: '000' },
  { name: 'Lifeline', detail: 'Crisis support, 24/7', phone: '13 11 14' },
  { name: "Men's Referral Service", detail: 'For people worried about their own behaviour', phone: '1300 766 491' },
];

export const TOPICS = [
  'Sharing the housework',
  'How we spend our weekends',
  'Phones at dinner',
  'Time with friends and family',
  'Bedtime and mornings',
];

export const BIG_TOPICS_NOTE =
  'Affairs, separation, major debt or anything that feels unsafe are better worked through with a counsellor than a phone.';

export const TIMEOUT_CHOICES = [20, 30, 60];

// "Why this step?" notes. Each technique is described in Bothways' own words
// and credited to the researchers behind it. No program names, trademarks or
// claims of endorsement, and no claims about the results of the original
// studies until Bothways itself has been tested.
export const WHY = {
  link: 'Each partner uses their own phone so private steps (the safety check, prep and debrief) stay private.',
  safety: 'Couple exercises are generally not recommended where there is violence or fear. Each partner is screened privately before anything joint unlocks, and answers are never shown to the other partner.',
  problem: 'Inspired by John and Julie Gottman\'s research on complaints versus criticism: describe the situation and how it affects you, not your partner\'s character. Seeing both views side by side shows you are often describing the same problem from two angles.',
  topic: 'Couples usually do better starting with a small, everyday issue, so you can practise the skill before using it on harder topics.',
  prep: 'Your opener combines two ideas. From the Gottmans\' research: how a conversation starts tends to predict how it ends, so start gently. From Marshall Rosenberg\'s work on compassionate communication: say what happened, how you feel, what you need, and make one specific request.',
  fear: 'Inspired by Sue Johnson\'s research on attachment in couples: arguments often cover a softer worry, like "I don\'t matter to you". Sharing it, only if it feels safe, can change the tone of the whole talk.',
  ready: 'Both partners must opt in before the conversation starts, so nobody is ambushed.',
  appreciate: 'Goodwill matters as much as technique. Andrew Christensen and Neil Jacobson\'s work on acceptance, and the Gottmans\' research on fondness and admiration, both stress noticing what you value in each other.',
  floor: 'Inspired by the speaker-listener technique developed by Howard Markman, Scott Stanley and colleagues: one person holds the floor, and the listener says back what they heard before responding. The goal is understanding, not agreement.',
  repair: 'The Gottmans\' research found that couples who do well still argue, but they make and accept "repair attempts": small phrases that take the heat out of a moment.',
  consider: 'Inspired by Andrew Christensen and Neil Jacobson\'s idea of empathic joining: before you reply, try to see the problem from your partner\'s side. Understanding them doesn\'t mean you agree.',
  park: 'Couples researchers, including the Gottmans and Markman and Stanley, warn against "kitchen-sinking": piling extra complaints into one argument. Talking about one problem at a time keeps it solvable. Parked topics are saved for another conversation.',
  pattern: 'Inspired by Andrew Christensen and Neil Jacobson\'s idea of stepping back together: describing the loop you both fall into as a shared pattern, rather than as one person\'s fault.',
  agree: 'One small, concrete step each keeps the focus on change you can actually make this week.',
  timeout: 'When people become "flooded" (heart racing, defensive), they stop listening well. The Gottmans recommend a break of at least 20 minutes, with an agreed time to come back.',
  debrief: 'Research on online couples programs has found that couples are far more likely to finish with light coaching support, so the app offers a coach and reminders.',
} as const;

export const CREDITS =
  'Inspired by published research from John and Julie Gottman, Andrew Christensen and Neil Jacobson, Howard Markman and Scott Stanley, Marshall Rosenberg, and Sue Johnson. Bothways is independent and is not affiliated with or endorsed by them or their organisations.';

export type WhyKey = keyof typeof WHY;
