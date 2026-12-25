// All user-facing research notes, screening items and resources live here so a
// clinical or legal reviewer can check them in one place.
window.CONTENT = {
  // Private safety check. Items are modelled on the themes of common intimate
  // partner violence screens (e.g. HITS: Hurt, Insult, Threaten, Scream) plus
  // fear and coercive control. NOT a validated instrument: replace with a
  // clinically reviewed screen before any real use.
  safetyQuestions: [
    { id: 'hurt', text: 'In the past 12 months, has your partner pushed, hit, slapped, choked or otherwise physically hurt you?', flagOn: 'yes' },
    { id: 'afraid', text: 'Do you ever feel afraid of your partner?', flagOn: 'yes' },
    { id: 'threaten', text: 'Does your partner threaten you, or yell in a way that scares you?', flagOn: 'yes' },
    { id: 'control', text: 'Does your partner control your money, your phone, or who you can see?', flagOn: 'yes' },
    { id: 'pressure', text: 'Has your partner ever forced or pressured you into sexual activity?', flagOn: 'yes' },
    { id: 'speak', text: 'Would you feel safe saying what you really think in a conversation with your partner?', flagOn: 'no' }
  ],

  // Australian services (numbers checked December 2026).
  resources: [
    { name: '1800RESPECT', detail: 'Domestic, family and sexual violence counselling, 24/7', phone: '1800 737 732' },
    { name: 'Emergency', detail: 'If you are in danger right now', phone: '000' },
    { name: 'Lifeline', detail: 'Crisis support, 24/7', phone: '13 11 14' },
    { name: "Men's Referral Service", detail: 'For people worried about their own behaviour', phone: '1300 766 491' }
  ],

  // Starter topics: everyday, solvable, low stakes.
  topics: [
    'Sharing the housework',
    'How we spend our weekends',
    'Phones at dinner',
    'Time with friends and family',
    'Bedtime and mornings'
  ],
  bigTopics: 'Affairs, separation, major debt or anything that feels unsafe are better worked through with a counsellor than a phone.',

  // "Why this step?" notes. Each says what the step is based on, without
  // claiming the trial results of the original programs.
  why: {
    link: 'Each partner uses their own phone so private steps (the safety check, prep and debrief) stay private.',
    safety: 'Joint couple exercises are generally not recommended where there is violence or fear. Each partner is screened privately before anything joint unlocks, and answers are never shown to the other partner.',
    topic: 'Couples programs usually start with a small, everyday issue so partners can practise the skill before using it on harder topics.',
    prep: 'Based on Gottman\'s "softened start-up": how a conversation begins tends to predict how it ends. Describing a feeling and a positive need lands better than criticism.',
    ready: 'Both partners must opt in before the conversation starts, so nobody is ambushed.',
    appreciate: 'Goodwill matters as much as technique. Integrative Behavioral Couple Therapy (IBCT) and Gottman both stress acceptance and appreciation, not only scripts.',
    floor: 'Based on the Speaker-Listener Technique from PREP: one person holds "the floor", and the listener paraphrases before they respond. The goal is understanding, not agreement.',
    pattern: 'Based on IBCT\'s "unified detachment": describing the cycle you both fall into as a shared pattern, rather than as one person\'s fault.',
    agree: 'One small, concrete step each keeps the focus on change you can actually make this week.',
    timeout: 'When people become "flooded" (heart racing, defensive), they stop listening well. Gottman recommends a break of at least 20 minutes, with an agreed return time.',
    debrief: 'Online couples programs based on IBCT (such as OurRelationship) found that couples were far more likely to finish with light coaching support, so the app offers a coach and reminders.'
  }
};
