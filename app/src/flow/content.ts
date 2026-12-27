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
  link: 'Each partner uses their own phone so private steps (prep and debrief) stay private.',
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

// ---------- Consent and privacy (DRAFT wording: for legal review before real users) ----------

/** Bump this when the wording changes, so everyone is asked again. */
export const CONSENT_VERSION = '2026-12-payments';

// Two ticks on the first screen.
export const CONSENT_ITEMS = [
  { id: 'adult', text: 'I\u2019m 18 or older.' },
  { id: 'policy', text: 'I agree to the privacy policy.' },
] as const;

/** Shown under the ticks, not ticked: who Bothways is not for, and where to get help. */
export const CONSENT_NOTE = 'Bothways is for everyday disagreements. It isn\u2019t counselling or a crisis service. If you feel afraid of your partner, please talk to someone first: 1800RESPECT on 1800 737 732, or 000 in an emergency.';

export type ConsentId = (typeof CONSENT_ITEMS)[number]['id'];

/** Privacy policy, written against the Australian Privacy Principles. Square-bracketed items are for the operator to fill in. */
export const PRIVACY: { h: string; p: string[] }[] = [
  { h: 'Who we are', p: [
    'Bothways is operated by [operator legal name and ABN]. You can contact us at [privacy contact email]. In this policy, \u201cwe\u201d means that operator.',
  ] },
  { h: 'What we collect', p: [
    'Your first name, and a code that links your account with your partner\u2019s.',
    'What you write during a conversation. Some of it is shared with your partner: the problem as you see it, the topic, what you appreciate, your pattern and your agreed steps. Your private preparation notes and your debrief ratings are only for you.',
    'If you choose to save your account, your mobile number.',
    'If you pay for a pass, a payment record: the monthly price, when it started, the date it\u2019s paid until, whether it\u2019s cancelled, and a reference number from Stripe, our payment provider. You give your card and contact details to Stripe on its own page. We never see your full card number, but we can see the name and email address you give Stripe.',
    'Technical records needed to run the service, such as an account ID and the times you used it. We don\u2019t use advertising or tracking tools.',
  ] },
  { h: 'Why we collect it', p: [
    'To run guided conversations between you and your partner, to let you sign in again, to take monthly payments for a pass and give refunds, to keep the service secure, and to meet our tax and record-keeping obligations. We don\u2019t sell your information or use it for advertising.',
  ] },
  { h: 'Who can see it', p: [
    'Your partner sees only the items listed above as shared. If you delete your account, your partner\u2019s app says that joint conversations have ended.',
    'Our service providers store and process information for us: Supabase, on Amazon Web Services servers in Sydney, Australia, for the database, and Twilio, to send sign-in codes by text if you save your mobile number. Twilio may process your number outside Australia, including in the United States.',
    'If you pay for a pass, Stripe collects your payment details and technical details about your device. It keeps your card details to take each monthly payment until you cancel, and uses the information to prevent fraud, under its own privacy policy at stripe.com/au/privacy. Stripe may process them outside Australia, including in the United States and India. We send Stripe the price and a random reference number. We don\u2019t send it your partner\u2019s name or anything you write in Bothways.',
    'Your partner can see that you two have a pass, and whether it\u2019s been cancelled. The app doesn\u2019t tell them who pays, but each payment will appear on the payer\u2019s card statement, and Stripe emails the payer about payments.',
    'We may disclose information if the law requires it, or to lessen a serious threat to someone\u2019s life, health or safety.',
  ] },
  { h: 'How long we keep it', p: [
    'Until you delete your account. You can do that at any time under Support and settings. It deletes your account and everything you entered, except payment records. If you are in a couple, your partner keeps what was shared with them during conversations you had together, until they delete their own account.',
    'We keep payment records for [5 years, or 7 if the operator is a company] after the last payment, because tax and company law require it. If you or your partner delete your account, the pass is cancelled. If you delete yours, we also remove the link between the record and your account. The record keeps its Stripe reference number, so we could still match it to the name and email address held by Stripe if we had to, for example to give a refund.',
  ] },
  { h: 'Access, correction and complaints', p: [
    'You can ask us for a copy of your information, or ask us to correct it, by contacting [privacy contact email]. We\u2019ll respond within 30 days.',
    'If you\u2019re unhappy with how we handled your information, contact us first. If we don\u2019t resolve it, you can complain to the Office of the Australian Information Commissioner at oaic.gov.au or on 1300 363 992.',
  ] },
  { h: 'Your safety', p: [
    'Bothways isn\u2019t an emergency service. If you\u2019re in danger, call 000. The support lines under Support and settings are free and confidential.',
  ] },
  { h: 'Changes', p: [
    'If we change this policy in a way that matters, we\u2019ll ask for your consent again in the app.',
  ] },
];
