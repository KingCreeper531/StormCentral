/**
 * Whether a "Civil Emergency Message" or a "Local Area Emergency" orders people to leave or to take shelter: their names
 * don't say it. By sentence, from 1,496 real ones (2010 to 2026; research/civil-orders). In doubt none: it keeps its own name
 * and rank then. Android has the same in CivilOrders.java, and civil-orders-checks.json holds both to the same answers.
 *
 * (No lookbehind: iPhones have it only since 2023.)
 */
export type CivilOrder = "ordered" | "leave" | "shelter" | "lifted";

const NAMES = /^(?:Civil Emergency Message|Local Area Emergency)$/;

const TEST = /\b(?:this is (?:only )?an? (?:test|drill|exercise)|test (?:only|message|shelter|ev[ae]c)|sent in error)\b/i;
/** Over: "THE EVACUATION ORDER HAS BEEN LIFTED". Not "until the all clear is given". */
const LIFTED = /\b(?:lifted|rescinded|revoked|cancel+ed|withdrawn|terminated|ceased|discontinued|downgraded|expired|allowed to expire|(?:evacuation|shelter.in.place|order) (?:has ended|is (?:now )?over)|no longer (?:in effect|necessary|needed|need|recommended|required|requested|asked|have to|under (?:an? |the |any )?(?:\w+ )?(?:ev[ae]c|shelter|order))|(?:may|can|(?:are|being) (?:now )?allowed(?: now allowed)? to) (?:now |safely )*return|safe to (?:return|re-?enter)|(?:issued|an) all.clear|all.clear (?:has|in|for))\b/i;
/** "Until the order is lifted", "has not been lifted": it stands. */
const UNTIL = /\b(?:until|till|when|once|before|unless)\b[^,]*$/i;
const NOT_LIFTED = /(?:\bnot|n['’]t|\bnever)\b[^,]{0,20}\b(?:lifted|rescinded|revoked|cancel+ed|withdrawn|terminated|safe to|expired|ended|allowed|return)\b/i;
/** "School is cancelled and all residents must evacuate": something else is. */
const STILL_TOLD = /\b(?:must|should|need to|have to|(?:is|are) (?:now |being )?(?:asked|told|urged|advised|ordered|requested|required) to)\b[^,]{0,40}\b(?:ev[ae]cuate|leave|shelter)|\b(?:mandatory )?ev[ae]cuation(?: order)? (?:is|remains) (?:now )?in effect\b/i;
const NO_LONGER = /\bno longer (?:need|have to|required|requested|asked)\b[^,]*/gi;
/** "May return except those living on Salter Pond Road": those may not. */
const EXCEPT = /\bexcept(?:ing|ion)?\b|\bbut not\b/i;
const OF_AN_ORDER = /ev[ae]c|shelter|all.clear/i;
/** Not ordered, or not here. */
const NOT = /\b(?:no|not|never)\b[^,]{0,30}\b(?:ev[ae]c(?!uee)\w*\b(?! you)|mandatory|shelter)|\b(?:no one|nobody|neither)\b|\bnot yet\b|\bev[ae]c\w*(?: orders?| notices?)?\b[^,]{0,20}\b(?:has|have|had|is|are|was|were) ?(?:not|n['’]t)\b (?:\w+ )?(?:ordered|issued|required|mandatory|necessary|needed|in (?:effect|place|force))\b|\b(?:do|does|are|is|need)n['’]t\b[^,]{0,30}\bev[ae]c(?!uee)\w*\b(?! you)/i;
/** Only to be ready for, or only if. An "evacuation warning" and levels 1 and 2 are that too. */
const LATER = /\bpre.?ev[ae]c|\b(?:heed|any) (?:any )?ev[ae]c|\bwill (?:receive|be able|be sent|be issued)\b|\breduc(?:ing|ed)\b|\bif (?:(?:an?|the|any) (?:\w+ )?ev[ae]cuation(?: orders?| notice)? (?:is|was|were|has|becomes|occurs)|you (?:need|must|require|choose|decide|have (?!not ev)|are (?:told|asked|ordered))|asked|told|urged|ordered|necessary|needed|requested|conditions|threatened|flooding|flash flooding|ev[ae]cuation|water levels)|\bwarnings? (?:is|are) issued|\b(?:prepared?|ready|set|preparing) (?:to|for)\b|\bbe (?:prepared|ready|set)\b|\bget ready\b|\bon (?:the )?alert\b|\bpossib(?:le|ility)|\bpotential|\bmay (?:be|become|include|need)|\bin case\b|\bbecomes (?:nec|mandatory)|\b(?:if|should|may|could|might|will|when)\b[^,]*\bbecome (?:nec|mandatory)|\b(?:when|once|in the event)\b (?:\w+ ){0,2}ev[ae]cuation orders? (?:is|are|has)\b|\b(?:may|could|might) (?:be )?(?:order|issue|follow)|\bconsidering\b[^,]{0,30}\bev[ae]c|\bstage 1|\blevel (?:1|2|one|two)\b|\bwarning only|\bfuture|\bplan to|\bunless you are fleeing/i;
/** Left to everybody's own choice. */
const MILD = /\bvoluntar|\bvolunteer to|\bev[ae]cuation (?:advisory|warning|watch)\b|\brecommend|\bsuggest|\bencourage/i;
/** But an evacuation that's recommended is what "residents are advised to evacuate" is. */
const RECOMMENDED = /\brecommend(?:s|ed|ing)?\b(?! (?:against|not))[^,]{0,140}\bev[ae]cuate\b|\brecommend(?:s|ed|ing)? (?:that |the |an |a |immediate |all |residents |to |people |you )*ev[ae]c|\bev[ae]cuations? (?:is |are |has been |have been |was )?(?:being )?(?:strongly |highly )?recommended\b/i;
/** What is lifted for some and not for others isn't over. */
const STANDS = /\b(?:remain(?:s|ing)?|still|continues?|stays?)\b[^,]{0,30}\b(?:in effect|in place|in force|ev[ae]cuated|sheltered)\b|\bev[ae]cuation (?:orders? )?(?:continues?|remains?|stands?)\b/i;
const AN_ORDER = /ev[ae]c|shelter.in.place|sheltered/i;
/** Of others, or of another place: "avoid the area, it's being evacuated", "places where someone could hide or take shelter". */
const ONE_BUILDING = /\b(?:school|hospital|building|nursing home|hotel|motel|jail|store|mall|plant|airport|terminal)\b[^,]{0,40}\bbeing ev[ae]c/i;
const AWAY = /\bavoid\b[^,]*\bbeing ev[ae]c|\bhide or\b|\bcall 9/i;

/** Why it was ordered: "due to the potential failure of the dam" makes no order less of one. */
const REASON = /((?:ev[ae]c|shelter).*?)\b(?:due to|because of)\b.*$/i;

const MANDATORY = /\bmandatory ev[ae]c/i;
const ORDERED =
  /\bev[ae]cuations? (?:now )?ordered\b|\bmandatory ev[ae]c(?!uee)|ev[ae]cuation (?:order )?is mandatory|\bmandat(?:es|ed|ing) (?:an? |the )?ev[ae]c|\bev[ae]c\w* orders?\b|\border(?:s|ed|ing)?\b[^,]{0,60}\bev[ae]c(?!uee)|\bev[ae]c(?!uee)\w*\b[^,]{0,60}\b(?:is|are|was|were|been) (?:hereby |being )?ordered|\blevel (?:3|three) ev[ae]c|\bgo (?:stage|now)\b|\bmust (?:now |immediately )?(?:ev[ae]cuate|leave (?!the roads|the area clear))|\b(?:(?:issu(?:ed|es|ing)|under) an? (?:immediate )?ev[ae]cuation|issued ev[ae]cuations)(?! (?:adv|warn|wat|alert))|\bev[ae]cuation\b.{0,120}\bis being issued/i;
/** The same in all but the word: "residents are asked to evacuate immediately", "move to higher ground now". */
const LEAVE =
  /\bev[ae]cuations? (?:has |have |is |are |was |were )?(?:been |now |currently )*(?:in progress|begun|put (?:in|into) place|occurring|occuring)\b|\brequest(?:s|ed|ing)? (?:the |an )?(?:immediate )?ev[ae]cuation\b|\bto ev[ae]cuated\b|\bnot (?:already )?ev[ae]cuated,? (?:please )?do so (?:now|immediately)|\bev[ae]cuation notice\b|\bev[ae]c(?!uee)\w* (?:\w+ ){0,6}(?:immediately|now)\b|\b(?:immediate|emergency) ev[ae]c(?!uee)|\bimmediately (?:ev[ae]cuate|leave)|\bleave (?:\w+ ){0,8}(?:immediately|now)\b|\byou need to leave\b|\b(?:asks?|asked|asking|advised|advising|urged?|urging|requested|requesting|requests?|told|notified|instructed|should|need(?:s|ed)?|necessary|are|please|area|now)\b.*\bev[ae]cuate\b|^\W*(?:please )?ev[ae]cuate\b|\burg(?:e|es|ing) the ev[ae]c|\brequested (?:the|an) (?:immediate )?ev[ae]c|\bev[ae]cuation requested by|\b(?:continue|implementing|implemented|begin) (?:the |an? )?(?:precautionary |immediate )?ev[ae]c|\b(?:need|requested|asked|told|advised|urged) to leave\b|\bto leave their homes\b|, ev[ae]cuate (?:the |areas|all|to )|\b(?:is|are) (?:also |now |currently )?(?:being ev[ae]cuated|ev[ae]cuating (?:the |all |some )?(?:residents|people|homes|houses|area|town))\b|\bev[ae]cuation of [^,]{0,80}\bis underway|\bev[ae]cuation zone is\b|\bremain ev[ae]cuated|\bev[ae]cuations?\b[^,]{0,80}\b(?:remains?|still|is|are) in (?:effect|place|force)\b/i;
/** Of floods. "Seek higher ground if needed" is advice. */
const HIGHER = /\b(?:move|moving|get|go|seek|to)\b (?:\w+ ){0,3}higher ground\b(?! if)/i;
const PRESSING = /\b(?:immediate(?:ly)?|now|should|must|advis\w+|asked|urge\w*|move|moving)\b/i;
const SHELTER = /\bremain sheltered\b|\b(?:need|continue|asked|told|advised|should)\b[^,]{0,20}\bshelter indoors\b|\bshelter.in.place\b|\b(?:take|seek) (?:immediate )?(?:shelter|cover)\b|\b(?:stay|remain|go|get) (?:indoors|inside)\b/i;
const NO_SHELTER = /\bstay.(?:at.)?home\b|\bstay off the road|\bshelter (?:information|locations?|is open|has been|for)|\bshelter at (?!home|once)|\blast seen/i;

/** "Stay inside unless officials ask you to evacuate". */
const UNLESS = /\bunless\b[^,]*$/i;
/** "No evacuations have been called for and people should shelter in place". */
const NONE_AND = /\bno ev[ae]cuations?\b[^,]{0,40}?\b(?:and|but)\b/i;
/** "Do not delay: evacuate" and "if you have not evacuated, do so" say no "not". */
const NOT_WAIT = /\bnot (?:delay|hesitate|wait to)\b/gi;
const DO_SO = /\bnot (?:already )?ev[ae]cuated,? (?:please )?do so/i;
const VOLUNTARY = /\bvoluntar/i;
const VOLUNTARY_ORDER = /\bvoluntary\W+(?:repeat\W+voluntary\W+)?ev[ae]c\w* orders?\b/i;
const SAYS_MANDATORY = /\bmandatory\b/i;
const PREVIOUSLY = /\bpreviously\b/i;
const ORDER = /order/i;

/** Nothing but the message's name. Over a lift, or over "shelter in place", it's only what it was called before. */
const TITLE = /^(?:(?:mandatory|immediate|emergency|ev[ae]cuation|shelter.in.place|orders?|warning|notice|update)\b\W*)+$/i;

/** Three dots are a comma in these texts, or the edge of a headline. */
const sentencesOf = (text: string) =>
  text.replace(/\s+/g, " ").replace(/mandat0ry/gi, "mandatory").replace(/ ?(?:\.{2,}|…) ?/g, " , ").replace(/ , (?=the following (?:\w+ )?message)/gi, ". ").replace(/\b([A-Z])\.(?=[A-Z]\b)/g, "$1").replace(/\bUS\. (?=\d|H(?:igh)?wa?y|Route|Rte)/gi, "US ").replace(/(\b(?:of|for|from|in|to|and|near|at)|,) St\. /gi, "$1 St ").split(/[.!?:](?=\s|$|[A-Z])| \* /).map((s) => s.replace(/ ,/g, ",").replace(/^[\s,]+|[\s,]+$/g, "")).filter(Boolean);

/** What it orders, or that it takes an order back, and the sentence that says so; null for neither, and for any other alert. */
export function civilOrder(event: string, headline: string | null | undefined, description: string): { is: CivilOrder; says: string } | null {
  const text = `${headline ?? ""}. ${description}`;
  if (!NAMES.test(event) || TEST.test(text)) return null;
  const said: Partial<Record<CivilOrder, string>> = {};
  let voluntary = false;
  let stands = false;
  const titles: Partial<Record<CivilOrder, string>> = {};
  // The first, but a few words of a headline ("EVACUATION ORDER - FIRE") only where no sentence says it.
  const say = (is: CivilOrder, s: string) => {
    if (is !== "lifted" && TITLE.test(s)) titles[is] ??= s;
    else if ((said[is]?.length ?? 0) < 40 && s.length > (said[is]?.length ?? 0)) said[is] = s;
  };
  for (const whole of sentencesOf(text)) {
    const s = whole.replace(NONE_AND, "");
    const told = s.replace(UNLESS, "");
    const mandatory = SAYS_MANDATORY.test(s);
    const not = NOT.test(s.replace(NOT_WAIT, "")) && !DO_SO.test(s);
    if (VOLUNTARY.test(s) && (not || !mandatory)) voluntary = true;
    const still = STANDS.test(s) && AN_ORDER.test(s);
    if (still) stands = true;
    if (!still && LIFTED.test(s.replace(UNTIL, "")) && !NOT_LIFTED.test(s) && !STILL_TOLD.test(s.replace(NO_LONGER, ""))) {
      if (OF_AN_ORDER.test(text) && EXCEPT.test(s)) say("leave", s);
      else if (OF_AN_ORDER.test(s)) say("lifted", s);
    } else if (((not || LATER.test(s.replace(REASON, "$1"))) && !(MANDATORY.test(s) && PREVIOUSLY.test(s))) || AWAY.test(s) || ONE_BUILDING.test(s)) continue;
    else if (ORDERED.test(told) && (!MILD.test(s) || mandatory || (ORDER.test(s) && !VOLUNTARY_ORDER.test(s)))) say("ordered", s);
    else if (MILD.test(s) && (VOLUNTARY.test(s) || !RECOMMENDED.test(s))) continue;
    else if (LEAVE.test(told) || RECOMMENDED.test(told) || (HIGHER.test(told) && PRESSING.test(told))) say("leave", whole);
    else if (SHELTER.test(told) && !NO_SHELTER.test(s)) say("shelter", whole);
  }
  if (!said.lifted) for (const is of ["ordered", "leave", "shelter"] as const) if (titles[is] && !(is === "leave" && said.shelter)) said[is] ??= titles[is];
  if (voluntary) delete said.leave;
  if (stands) delete said.lifted;
  for (const is of ["ordered", "leave", "shelter", "lifted"] as const) if (said[is]) return { is, says: said[is] };
  return null;
}
