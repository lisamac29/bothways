/* Private support note: when someone's own words suggest fear or violence, their phone (only theirs)
 * can show where to get help. It asks nothing, blocks nothing, and nothing about it is saved or sent.
 * Off until the owner decides. The word list and wording need a clinician's review. */

export const SUPPORT_NOTE_ON = false;

const FEAR = [
  /\b(scared|afraid|frightened|terrified) (of|to (tell|say|go|leave)\b.*\b(him|her|them|you)\b)/i,
  /\bbe (scared|afraid|frightened) at home\b|\bfrightened at home\b/i,
  /\b(he|she|they|you)(['\u2019]ll| will| might| could)? (hits?|hurts?|chokes?|punch(es|ed)?|slap(s|ped)?|shov(es|ed)|kick(s|ed)?|threaten(s|ed)?) (me|the kids)\b/i,
  /\b(smash|smashed|smashes|punched|punches) (my|the|a)\b/i,
  /\b(checks?|checking|went through|goes through|tracks?) my (phone|messages|location)\b/i,
  /\bwon['\u2019]?t let me (see|go|leave|work|have)\b/i,
  /\b(ask|asking) (his|her|their|your) permission\b/i,
];

export const soundsAfraid = (...texts: string[]) => texts.some((t) => FEAR.some((re) => re.test(t)));
