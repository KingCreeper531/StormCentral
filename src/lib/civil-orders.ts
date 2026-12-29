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
const LIFTED = /\b(?:lifted|rescinded|revoked|cancel+(?:ed|s)|withdrawn|terminated|ceased|discontinued|downgraded|expired|reduced to (?:a )?voluntary|allowed to expire|(?:evacuations?|shelter.in.place|orders?|request)(?: to [^,]{0,60})? (?:(?:has |have )?ended|(?:is|are) (?:now )?over)|no longer (?:in effect|necessary|needed|need|recommended|required|requested|asked|advised|have to|under (?:an? |the |any )?(?:\w+ )?(?:ev[ae]c|shelter|order))|(?:may|can|(?:are|being) (?:now )?allowed(?: now allowed)? to) (?:now |safely )*return|safe to (?:return|re-?enter)|(?:issued|an) all.clear|all.clear (?:has|in|for))\b/i;
/** "Stay inside until the order is lifted": it stands. But not "the order in effect until further notice has been lifted". */
const UNTIL = /^(.*?)\b(?:until|till|when|once(?! again| more)|before|unless)\b[^,]*$/i;
const TELLS = /^\W*$|^\W*(?:please |mandatory )?(?:shelter|stay|remain|ev[ae]cuat\w+)\b(?! (?:orders?|in place (?:orders?|warning)))|\b(?:must|should|may|can|cannot|will|do|does|is|are|remains?|stays?|continues?|need)\b/i;
const WHICH = /\b(?:that|which|who)\b.*$/i;
/** "Has not been lifted", "will be lifted on Friday". */
const NOT_LIFTED = /(?:\bnot|n['’]t|\bnever|\bcannot)\b[^,]{0,20}\b(?:lifted|rescinded|revoked|cancel+ed|withdrawn|terminated|safe to|expired|ended|allowed|return)\b|\b(?:may|could|might|will|to) (?:\w+ )?be (?:lifted|rescinded|cancel+ed)\b/i;
/** "May return except those living on Salter Pond Road": those may not. */
const EXCEPT = /\bexcept(?:ing|ion)?\b(?! (?:as|that)\b)|\bexcluding\b|\bbut not (?!all|every)|\ball but\b|\bother than\b/i;
const NO_EXCEPT = /\bwithout exception\b/i;
const RETURN = /\breturn\b/i;
const OF_AN_ORDER = /ev[ae]c|shelter|all.clear/i;
/** Not ordered, or not here. */
const NOT = /\b(?:no|not|never)\b[^,]{0,30}\b(?:ev[ae]c(?!uee)\w*\b(?! you)|mandatory|shelter)|\bnot yet\b|\b(?:ev[ae]c(?!uee)\w*|shelter.in.place)\b[^,]{0,70}\b(?:has|have|had|is|are|was|were|will) ?(?:not|n['’]t)\b (?:\w+ ){0,4}?(?:ordered|issued|required|mandatory|necessary|needed|called|declared|announced|initiated|implemented|in (?:effect|place|force))\b|\bev[ae]c\w*(?: orders?)? does(?: not|n['’]t) apply\b|\b(?:rumou?rs?|false|untrue|disregard|denied|in error|mistake)\b|\b(?:do|does|are|is|need)n['’]t\b[^,]{0,30}\bev[ae]c(?!uee)\w*\b(?! you)/i;
/** Of somebody, not of the order. */
const NOBODY = /\b(?:no one|nobody|neither)\b/i;
/** Only to be ready for, or only if. An "evacuation warning" and levels 1 and 2 are that too. */
const LATER = /\bpre.?ev[ae]c|\b(?:heed|any) (?:any )?ev[ae]c|\bwill (?:receive|be able|be sent|be issued)\b|\breduc(?:ing|ed)\b|\bif (?:(?:an?|the|any) (?:\w+ )?ev[ae]cuation(?: orders?| notice)? (?:is|was|were|has|becomes|occurs)|you (?:need|must|require|choose|decide|have (?!not ev)|are (?:told|asked|ordered))|asked|told|urged|ordered|necessary|needed|requested|conditions|threatened|flooding|flash flooding|ev[ae]cuation|water levels)|\bwarnings? (?:is|are) issued|\b(?:prepared?|ready|set|preparing) (?:to|for)\b|\bbe (?:prepared|ready|set)\b|\bget ready\b|\bpossib(?:le|ility)|\bpotential|\b(?:may|might|could) (?:have to|need)\b|\bmay (?:be|become|include)|\bshould (?:an? |the |any |mandatory )+ev[ae]cuations?\b|\bif (?:\w+ ){1,3}must\b|\bin case\b|\bbecomes (?:nec|mandatory)|\b(?:if|should|may|could|might|will|when)\b[^,]*\bbecome (?:nec|mandatory)|\b(?:when|once|in the event)\b (?:\w+ ){0,2}ev[ae]cuation orders? (?:is|are|has)\b|\b(?:may|could|might) (?:be )?(?:order|issue|follow)|\b(?:consider(?:ing|ed)?|under consideration|discussing|decide|decision)\b[^,]{0,30}\bev[ae]c|\bev[ae]c\w*(?: orders?)? (?:is|are|could|may|might) (?:\w+ )?(?:likely|expected|considered|consideration|come)\b|\b(?:could|might) be (?:asked|told|ordered|advised|required)\b|\b(?:standby|stand by|drill|if they need|when issued)\b|\bwhen to ev[ae]c|\bknow your\b|\border information\b|\b(?:follow|obey|comply with|ignor(?:e|es|ing)|listen for|watch for|alert for|including)\b[^,]{0,20}\bev[ae]cuation orders?\b|\bif (?:there is an? (?:strong )?(?:gas|chemical)? ?(?:smell|odor)|you (?:smell|feel|detect))|\bstage 1|\blevel (?:1|2|one|two)\b|\bwarning only|\bfuture|\bplan to|\bunless you are fleeing/i;
/** Left to everybody's own choice. */
const MILD = /\bvoluntar|\bvolunteer to|\bev[ae]cuation (?:advisory|warning|watch)\b|\brecommend|\bsuggest|\bencourage/i;
/** But an evacuation that's recommended is what "residents are advised to evacuate" is. */
const RECOMMENDED = /\brecommend(?:s|ed|ing)?\b(?! (?:against|not))[^,]{0,140}\bev[ae]cuate\b|\brecommend(?:s|ed|ing)? (?:that |the |an |a |immediate |all |residents |to |people |you )*ev[ae]c|\bev[ae]cuations? (?:is |are |has been |have been |was )?(?:being )?(?:strongly |highly )?recommended\b/i;
/** What is lifted for some and not for others isn't over. */
const STANDS = /\b(?:remain(?:s|ing)?|still|continues?|stays?)\b[^,]{0,30}\b(?:in effect|in place|in force|ev[ae]cuated|sheltered)\b|\bev[ae]cuation (?:orders? )?(?:continues?|remains?|stands?)\b/i;
const AN_ORDER = /ev[ae]c|shelter.in.place|sheltered/i;
/** "On alert" is to be ready; but "Zone A must evacuate now, Zone B is on alert". */
const ON_ALERT = /\bon (?:the )?alert\b/i;
/** Of others, or of another place: "avoid the area, it's being evacuated", "places where someone could hide or take shelter". */
const AWAY = /\bavoid\b[^,]*\bbeing ev[ae]c|\bhide or\b|\bcall 9/i;
/** "The school is being evacuated", not "homes near the school". */
const ONE_BUILDING = /^(?:(?!(?:near|around|of|along|within|on|behind|by|from|south|north|east|west|residents|people|everyone|homes)\b)[\w'’-]+ ){0,6}(?:schools?|hospital|buildings?|nursing home|hotel|motel|jail|store|mall|plant|airport|terminal)\b[^,]{0,40}\bbeing ev[ae]c/i;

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
const NONE_AND = /\bno ev[ae]cuations?\b[^,]{0,40}?\b(?:and|but) (?=(?:it is|people|residents|citizens|everyone|persons|those|you)\b(?![^,]*\b(?:rumou?rs?|disregard|not)\b))/i;
/** "Do not delay: evacuate" and "if you have not evacuated, do so" say no "not". */
const NOT_WAIT = /\bnot (?:delay|hesitate|wait to)\b/gi;
const DO_SO = /\bnot (?:already )?ev[ae]cuated,? (?:please )?do so/i;
const VOLUNTARY = /\bvoluntar/i;
const VOLUNTARY_ORDER = /\bvoluntary\W+(?:repeat\W+voluntary\W+)?ev[ae]c\w* orders?\b/i;
const SAYS_MANDATORY = /\bmandatory\b/i;
const PREVIOUSLY = /\bpreviously\b/i;
const ORDER = /order/i;

/** Where another statement may begin. */
const CLAUSES = /, | (?:and|but|however|although|while|as) /i;
const IF = /^\W*(?:if|when|once|should|in case|in the event|unless)\b/i;
/** Somebody has to do it now: it counts beside a "not", a "possible" and a lift, too. */
const MUST = /\b(?:must|(?:is|are) (?:\w+ )?ordered to) (?:\w+ ){0,2}(?:ev[ae]cuate|leave (?:now|immediately))\b|\bev[ae]cuations?\b(?: orders?)?(?: [^,]{0,60})? (?:(?:has|have) been|is|are) (?:\w+ )?(?:ordered|declared)\b|\b(?:mandatory ev[ae]cuations?|ev[ae]cuation orders?)\b(?: [^,]{0,60})? (?:is|are) (?:\w+ )?in effect\b|\b(?:has|have) ordered (?:an? |the )?(?:\w+ )?ev[ae]cuation\b/i;
const ONLY_IF = /\b(?:if|when|once|whether|should|unless|in case|event|plan|will|may (?:be|have)|might|could|prepared?|ready)\b/i;
const ASKED = /\b(?:should|need to|(?:asked|told|urged|advised) to) (?:\w+ ){0,2}ev[ae]cuate\b|^\W*ev[ae]cuate (?:now|immediately)\b/i;
const INSIDE = /\b(?:must|should|need to|(?:asked|told|urged|advised|ordered) to) (?:\w+ ){0,2}(?:shelter.in.place|(?:stay|remain) (?:indoors|inside))\b/i;
/** "Lifted for Dunbar but remains in effect for Institute". */
const GOES_ON = /^\W*(?:it )?(?:still |remains?\b|continues?\b)/i;
/** A line that says no more than a name: "LAKE COUNTY EVACUATION ORDER". */
const SAYS = /\b(?:is|are|was|has|have|been|be|must|should|now|for|of|in|ordered|issued|remains?|continues?)\b/i;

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
    const no = (c: string) => NOT.test(c.replace(NOT_WAIT, "")) && !DO_SO.test(c);
    const not = no(s);
    if (VOLUNTARY.test(s) && (not || !mandatory)) voluntary = true;
    const clauses = s.split(CLAUSES);
    // Of its statements those that hold by themselves: no "not", no "if", nothing lifted.
    const plain = IF.test(s) ? [] : clauses.filter((c) => !no(c) && !LIFTED.test(c) && !MILD.test(c));
    // "Due to a possible dam failure an evacuation has been ordered": what is possible isn't the order.
    const must = plain.some((c) => MUST.test(c) && !ONLY_IF.test(c));
    const asked = plain.some((c) => ASKED.test(c) && !LATER.test(c) && !ON_ALERT.test(c));
    const until = UNTIL.exec(s);
    const open = until && TELLS.test(until[1]!.replace(WHICH, "")) ? until[1]! : s;
    if (LIFTED.test(open) && !NOT_LIFTED.test(s)) {
      // An exception to something else that is lifted, or to roads that are open, is none here.
      const at = clauses.findIndex((c) => EXCEPT.test(c) && !NO_EXCEPT.test(c));
      const from = at < 0 ? 0 : clauses[at]!.search(EXCEPT);
      const but = at < 0 ? "" : from < 3 ? (clauses[at - 1] ?? "") : clauses[at]!.slice(0, from);
      if (must) say("ordered", s);
      else if (asked || (LIFTED.test(but) && (AN_ORDER.test(but) || (RETURN.test(but) && OF_AN_ORDER.test(text))))) say("leave", s);
      else if (clauses.some((c) => !VOLUNTARY.test(c) && ((STANDS.test(c) && AN_ORDER.test(c)) || GOES_ON.test(c)))) {
        stands = true;
        say(/shelter/i.test(s) ? "shelter" : mandatory ? "ordered" : "leave", s);
      } else if (plain.some((c) => INSIDE.test(c))) say("shelter", s);
      else if (OF_AN_ORDER.test(s)) say("lifted", s);
      continue;
    }
    if (STANDS.test(s) && AN_ORDER.test(s)) stands = true;
    if (must) say("ordered", s);
    else if (((not || NOBODY.test(s) || ON_ALERT.test(s) || LATER.test(s.replace(REASON, "$1"))) && !(MANDATORY.test(s) && PREVIOUSLY.test(s))) || AWAY.test(s) || ONE_BUILDING.test(s)) {
      if (asked) say("leave", s);
    } else if (ORDERED.test(told) && (!MILD.test(s) || mandatory || (ORDER.test(s) && !VOLUNTARY_ORDER.test(s)))) say(IF.test(s) ? "leave" : "ordered", s);
    else if (MILD.test(s) && (VOLUNTARY.test(s) || !RECOMMENDED.test(s))) continue;
    else if (LEAVE.test(told) || RECOMMENDED.test(told) || (HIGHER.test(told) && PRESSING.test(told))) say("leave", whole);
    else if (SHELTER.test(told) && !NO_SHELTER.test(s)) say("shelter", whole);
  }
  if (said.lifted && said.ordered && !SAYS.test(said.ordered)) delete said.ordered;
  if (!said.lifted) for (const is of ["ordered", "leave", "shelter"] as const) if (titles[is] && !(is === "leave" && said.shelter)) said[is] ??= titles[is];
  if (voluntary) delete said.leave;
  if (stands) delete said.lifted;
  for (const is of ["ordered", "leave", "shelter", "lifted"] as const) if (said[is]) return { is, says: said[is] };
  return null;
}
