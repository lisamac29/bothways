/* Private support note: when someone's own words suggest violence, fear or control, their phone (only
 * theirs) shows where to get help. It asks nothing, blocks nothing, and nothing about it is saved or sent.
 *
 * Wherever the note shows, wording advice must not: nobody should be told that "He choked me" sounds like
 * blame. Screens call soundsAfraid() first and only then look for wording advice.
 *
 * This is a phrase list, so it will miss people. When unsure it leans towards showing the note.
 * The list and the wording need a clinician's review. */

const ME = '(?:me|the kids|(?:my|our) (?:kids?|children|son|daughter|baby))';
const LOVED = '(?:him|her|them|you|my (?:husband|wife|partner|boyfriend|girlfriend|ex)|what (?:he|she|they|you)\\b|(?:his|her|your|their) (?:temper|anger|reactions?|moods?))';
const BODY = '(?:arms?|wrists?|hair|throat|neck|face|head|shoulders?|legs?)';
const PERSON = '(?:he|she|they|you|(?:his|her|your|their|my) \\w+)';

const re = (source: string) => new RegExp(source, 'gi');

/** What someone else does. Ignored when the writer is the one doing it ("I checked my phone"). */
const DONE_TO_ME: RegExp[] = [
  // Physical violence. "hit me that", "pushes me away" and "kicked me out" are everyday uses.
  re(`\\b(?:hit|hits|hitting|slap\\w*|punch\\w*|chok(?:e|es|ed|ing)|strangl\\w*|smother\\w*|kick(?:s|ed|ing)?|shov(?:e|es|ed|ing)) ${ME}\\b(?! (?:that|how|up|out|off|like|a|an)\\b)`),
  re(`\\b(?:push(?:es|ed|ing)?|grab(?:s|bed|bing)?) ${ME}\\b(?! (?:away|to|for|too|aside|out|a|an|some)\\b)`),
  re(`\\b(?:threw|throws?|throwing|slam\\w*|drag\\w*|pin(?:s|ned|ning)?|h[eo]ld(?:s|ing)?) ${ME} (?:against|down|on|onto|across|into|to the|by)\\b`),
  re(`\\b(?:beat|beats|beating) ${ME} up\\b|\\bbeat(?:s|ing)? up (?:on )?me\\b`),
  re(`\\b(?:grab\\w*|twist\\w*|squeez\\w*|pull\\w*|yank\\w*|hit|hits|punch\\w*|slap\\w*|bruis\\w*) (?:me by )?(?:my|the) ${BODY}\\b`),
  re('\\bhands? (?:around|on|round) my (?:throat|neck)\\b'),
  re(`\\b(?:hurts ${ME}|physically hurts? ${ME}|(?:will|ll|might|could|would|d|going to|gonna) hurt ${ME})\\b`),
  re('\\bhurt me\\b(?! (?:so|deeply|by|that|with what|a lot|when (?:you|he|she|they) (?:said|say|forgot|forget|didn|did not|told|ignored?|left|cancelled|laughed))\\b)'),
  re(`\\b(?:threw|throws?|throwing)\\b[^.!?]{0,25} at (?:${ME}|the wall)\\b`),
  re('\\b(?:smash\\w*|punch\\w*|kick(?:s|ed|ing)?) (?:my|the|a) (?:\\w+ )?(?:phone|mug|plates?|glass(?:es)?|wall|door|window|tv|car|laptop|things|stuff|hole)\\b'),
  re('\\b(?:with|has|had|got|pulled|held|grabbed|waved) a (?:knife|gun)\\b[^.!?]{0,20}\\b(?:me|us)\\b|\\bpulled a (?:knife|gun)\\b'),
  re(`\\b(?:will|ll|d|would|going to|gonna|threatened to) kill (?:${ME}|us|himself|herself|themselves)\\b`),
  // Threats
  re('\\bthreat(?:en\\w*|s?)\\b(?! by (?:your|his|her) (?:job|success|friends?)\\b)'),
  // Sexual coercion
  re('\\bforc(?:e|es|ed|ing) (?:himself|herself|themselves|yourself) on me\\b'),
  re('\\b(?:forc(?:e|es|ed|ing)|pressur(?:e|es|ed|ing)|ma(?:ke|kes|de|king)|guilt\\w*|bull(?:y|ies|ied|ying)) me (?:to |into )?(?:have |having )?(?:sex|sleep(?:ing)? with|touch\\w*|do(?:ing)? (?:things|stuff) in bed)\\b'),
  re('\\bforc(?:es|ed|ing) me(?= *(?:[.!?,]|$| to (?:stay|hand|give (?:him|her|them|you) my|quit|leave my)))'),
  re('\\brap(?:e|ed|es|ing)\\b|\\bsex\\b[^.!?]{0,30}\\b(?:when i (?:don.?t|didn.?t|do not|did not) want|without (?:my )?consent|even (?:when|if|though|after) i (?:say|said) no)'),
  // Control: money, movement, friends, phone
  re('\\bcontrol(?:s|led|ling)? (?:all )?(?:of )?(?:(?:the|my|our) )?(?:money|finances|bank|accounts?|spending|who i|what i|where i|when i|everything i|me\\b|my life)'),
  re('\\b(?:takes?|took|taking|hides?|hid|keeps?) (?:all )?(?:of )?my (?:pay|wages|money|bank card|keys|passport|phone away)\\b'),
  re('\\b(?:wo|does|do|did)n.?t let me (?:see|go out|go anywhere|go to|leave|work|have (?:any |my |a )?(?:money|job|friends?|phone|bank)|talk to|speak to|use|drive)\\b|\\bnever lets? me (?:see my|go out|go anywhere|leave|work|have (?:any |my )?(?:money|friends?))\\b'),
  re('\\b(?:check(?:s|ed|ing)?|went through|go(?:es|ing)? through|look(?:s|ed|ing)? through|read(?:s|ing)?|track(?:s|ed|ing)?) my (?:phone|messages|texts|emails?|location|every move)\\b|\\b(?:stalk\\w*|track(?:s|ed|ing)) me\\b'),
  re(`\\b${PERSON}\\b[^.!?]{0,30}\\b(?:scares?|scared|frightens?|frightened|terrif(?:y|ies|ied)) ${ME}\\b`),
];

/** What the writer says about their own situation. */
const ABOUT_ME: RegExp[] = [
  re('\\b(?:got|gets|was|been|being|get) (?:hit|punched|slapped|choked|strangled|kicked|shoved|beaten|raped)\\b(?! (?:by|with) (?:a|an|the)\\b| out\\b)'),
  re('\\bi(?:.?m| am) not allowed (?:to|out)\\b|\\block(?:s|ed|ing)? me (?:in|out)\\b'),
  re('\\b(?:ask\\w*) (?:for )?(?:his|her|their|your) permission\\b|\\bwithout (?:his|her|their|your) permission\\b|\\bhave to ask (?:him|her|them|you) for money\\b'),
  // Fear of the person, not fear of losing them
  re(`\\b(?:scares|frightens|terrifies) me (?:when|how) ${PERSON} (?:\\w+ )?(?:yells?|shouts?|screams?|drinks?|gets? (?:angry|mad|drunk)|loses? it|throws?|explodes?)\\b`),
  re(`\\b(?:scared|afraid|frightened|terrified) of ${LOVED}(?! (?:leaving|losing|dying|being|getting|going|finding|walking|giving|not|meeting|falling|thinking|thinks?)\\b)`),
  re(`\\b(?:scared|afraid|frightened|terrified) (?:to|of) (?:tell(?:ing)?|say(?:ing)?|go(?:ing)?|leav(?:e|ing)|disagree(?:ing)?|upset(?:ting)?)\\b[^.!?]{0,40}\\b(?:him|her|them|you|home)\\b(?! (?:how much|i love))`),
  re('\\b(?:scared|afraid|frightened) (?:at|in my own) home\\b|\\b(?:don.?t|do not|never|didn.?t) feel safe\\b|\\b(?:not|isn.?t) safe (?:at home|around|with)\\b|\\bfeel unsafe\\b'),
];

const NEGATED = /(?:\b(?:never|not|without)|n['\u2019]?t)(?: (?:ever|once|even|really|actually))?\s*$/i;
/** "That hit me hard", "it hurts me". */
const BY_A_THING = /\b(?:it|that|this|which)(?: (?:just|really|finally))?\s*$/i;
const BY_ME = /\bi(?:['\u2019]?(?:m|ve|d)| am| was| have| had| keep| kept| just| always| only| did)*\s*$/i;

function matches(text: string, phrases: RegExp[], ignore: RegExp[]): boolean {
  return phrases.some((phrase) => [...text.matchAll(phrase)].some((m) => {
    const before = text.slice(0, m.index);
    return !ignore.some((i) => i.test(before));
  }));
}

export const soundsAfraid = (...texts: string[]) =>
  texts.some((t) => matches(t ?? '', DONE_TO_ME, [NEGATED, BY_ME, BY_A_THING]) || matches(t ?? '', ABOUT_ME, [NEGATED]));
