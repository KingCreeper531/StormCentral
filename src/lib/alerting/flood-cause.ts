import { translate, type Lang } from "../i18n/core";
import { cutTo } from "./said";

/**
 * What the bulletin says of a flood, for those who don't read English: whether it threatens lives, and where the water
 * comes from. From a broken dam or an ice jam it comes without rain, and after the rain has stopped. That thunderstorms or
 * heavy rain cause it isn't said: nobody does anything else for it. Android has the same in FloodCause.java, and
 * flood-cause-checks.json holds both to the same answers: a new cause goes into all three.
 */

/** Places by these names, and what else breaks. */
const NAMES = /\b(?:broken |ice[ -]jam )?(?:dam|levee|dike|glacier|jam|break) (?:road|rd|street|st|lane|drive|avenue|ave|creek|canyon|park|national|county|campground|bay|trail|bridge)\b/gi;
const OTHERS = /\b(?:failure|breach|collapse) of (?:an? |the |several )?(?:[\w-]+ ){0,2}(?:culverts?|pipes?|pipeline|mains?|pumps?|drains?|sewers?|bridge|road|walls?|hillside|slope|bank|tunnel|canal|power|buildings?|roof|house|home|barn)\b|\b(?:water|power) (?:main|line) (?:break|failure)\b|\b(?:power|pump|equipment|electrical|communications?) (?:failures?|outages?)\b/gi;
/** Before the dams: people build none of ice. */
const ICE = /\bice[ -]?(?:jam|dam)(?:s|med|ming)?\b/gi;
/** The first that fits a sentence counts. */
export const CAUSES: readonly (readonly [says: RegExp, cause: string])[] = [
  [/^(?=.*\bglaci(?:er|al))(?=.*\b(?:outburst|icejam|releas|drain|dammed))/i, "from a glacial lake"],
  // First: where it stood may be a dam. "Once the ice jam breaks" is no break yet.
  [/^(?!.*\b(?:when|until|if|once|expected|may|might|could|will|possible|potential|likely|imminent)\b)(?!.*\b(?:failure|breach|collapse) (?:of|at) (?!(?:an? |the )?icejam).*\bdams?\b)(?=.*(?:\bicejam (?:break(?:up|age)?|release|failure)\b|\b(?:break|release|failure) of (?:an? |the )?icejam\b|\bicejam\b(?: [\w'-]+){0,6} (?:broke|broken|breaking up|released|let go|gave way|given way|moved out|failed)\b))/i, "from an ice jam that let go"],
  [/\b(?:dam or levee|levee or dam)\b.*\b(?:fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way|gave way)|\b(?:fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way|gave way).*\b(?:dam or levee|levee or dam)\b/i, "from a dam or levee failure"],
  [/\b(?:levees?|dikes?)(?: (?:has|have|had|is|are|was|were|may|might|could|will|be|been|being|now|about|to|expected|and|or|in|danger|of|upstream|downstream|\w+ly))* (?:fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way|gave way)|\b(?:levees?|dikes?)(?: [\w'-]+){0,8} (?:(?:has|have|had|is|are|was|were) (?:[\w]+ )?(?:failed|failing|breached|breaching|collapsed|collapsing|broken|given way|giving way)|(?:in )?(?:\w+ )?danger of (?:failing|breaching|collapsing|breaking))\b|\b(?:failures?|breach|breech|collapse|rupture)\b.*\b(?:levees?|dikes?)\b|\b(?:broken|breached|failed|failing) (?:levees?|dikes?)\b/i, "from a levee failure"],
  [/\bdams?(?: (?:has|have|had|is|are|was|were|may|might|could|will|be|been|being|now|about|to|expected|and|or|in|danger|of|upstream|downstream|\w+ly))* (?:fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way|gave way)|\bdams?(?: [\w'-]+){0,8} (?:(?:has|have|had|is|are|was|were) (?:[\w]+ )?(?:failed|failing|breached|breaching|collapsed|collapsing|broken|given way|giving way)|(?:in )?(?:\w+ )?danger of (?:failing|breaching|collapsing|breaking))\b|\b(?:failures?|breach|breech|collapse|rupture)\b.*\bdams?\b|\b(?:broken|breached|failed|failing) dams?\b|\b(?:failure|breach|collapse)\b.*\bof\b.*\b(?:lake|reservoir|pond)\b/i, "from a dam failure"],
  [/\b(?:levees?|dams?|dikes?)\b.*\bover-?topp|\bover-?topp.*\b(?:levees?|dams?|dikes?)\b|\b(?:spill|flow|pour)\w* over\b.*\b(?:levees?|dams?|dikes?)\b/i, "from water going over a dam or levee"],
  [/\b(?:dam|reservoir|flood ?gates?|spillway)\b.*\breleas(?!ed an? )|\breleas(?!ed an? ).*\b(?:dam|reservoir)\b|\breleas\w* (?:of )?(?:water )?from\b.*\blake\b|\bgates? open/i, "from water let out of a dam"],
  [/\bicejam/i, "from an ice jam"],
  [/\bsnow ?-?melt|\bmelting (?:of )?(?:the )?snow/i, "from melting snow"],
];
const NOT = /\b(?:not|no|never|without)\b|n't\b/i;
/** What only would be, is over, or never was. In doubt it counts: a real failure that is missed is the worse mistake. */
const UNREAL = /\b(?:if(?! (?:you (?:live|are)|your|in|near|below|downstream)\b)|unless|should (?:the|an?|any|this|that|either|there be))\b[^,]{0,60}\b(?:failure (?:becomes|is|occurs|happens)|fails?|breaks?|breach(?:es)?|collapses?|bursts?|were to)\b|(?:^\W*|\.\.\.|[;:] ?)should (?!(?:move|leave|evacuate|seek|go|get|stay|avoid|take|be|remain|act|not|now|immediately|also)\b)[^,]{0,60}\b(?:fails?|breaks?|breach(?:es)?|collapses?|bursts?|were to)\b|\b(?:when|until|once)\b[^,]{0,60}(?:\b(?:fails|breaks|collapses|bursts|were to)\b(?! (?:is|are|was|were|has|have|in)\b)|\b(?:dams|levees|dikes) (?:fail|break|breach|collapse|burst)\b|\b(?:dam|levee|dike) breaches\b|\b(?:break|breach|collapse|failure) (?:occurs|happens|begins|starts)\b)|\bwould (?:be )?(?:fail|break|breach|collapse|burst)|\b(?:dam|levee|dike) (?:failure|breach|collapse) would\b|\b(?:averted|rumou?rs?|unfounded)\b|\bfalse (?:reports?|alarms?|information)\b|\b(?:is|are|was|were|proved|proven) false\b|\bprevented\b(?! (?:access|entry|travel)\b)(?!.* from (?!fail|break|breach|collaps|burst|giv)\w+ing\b)|\b(?:failed|broke|breached|collapsed|burst|failure) in (?:19|20)\d\d\b/i;
/** "The failure is imminent, and when the dam breaks": that it's about to is no "if". */
const IS_SOON = /^(?!.*\b(?:if|unless|should|when|once|until)\b.*\bimminent\b).*\bimminent\b/i;
const NOT_SOON = /\b(?:no|not)\b[^,;]*\bimminent\b/i;
const MAYBE = /\b(?:possible|potential|potentially|likely|may|might|could|threat|risk)\b/i;
const SOON = /\bimminent\b/i;
/** "...in and around the Museum Fire scar" */
const SCAR = /\bthe ((?:[A-Z][\w.'-]* )+?)(?:[Bb]urn )?[Ss]car\b/;

/** Of a dam or levee that hasn't broken yet also how sure it is. */
function causeIn(text: string, watch: boolean): string | undefined {
  // (No lookbehind: iPhones have it only since 2023. "St. Mary Dam" stays whole.)
  const sentences = text.replace(/((?:[A-Za-z]{3,}|\b[AP]M|\d)[.!]) (?=[A-Z])/g, "$1\n").split("\n").map((s) => s.replace(NAMES, " ").replace(OTHERS, " ").replace(ICE, "icejam"));
  // "The dam failed and evacuations are not complete": only the part with the "not" doesn't count.
  const told = sentences.filter((s) => !UNREAL.test(s) || (IS_SOON.test(s) && !NOT_SOON.test(s))).flatMap((s) => (!NOT.test(s) || (SOON.test(s) && !NOT_SOON.test(s)) ? [s] : s.split(/ (?:and|but) |; /).filter((part) => !NOT.test(part))));
  for (const [says, cause] of CAUSES) {
    const s = told.find((x) => says.test(x));
    if (!s) continue;
    if (!cause.endsWith("failure")) return cause;
    return SOON.test(s) && !watch ? cause.replace("a ", "an imminent ") : MAYBE.test(s) || watch ? cause.replace("a ", "a possible ") : cause;
  }
}

/** Whether a dam or a levee has failed by these words, or is about to: water that comes faster and further than rain brings it. One that only may isn't one yet. */
export const damFails = (text: string): boolean => /^from (?:an imminent|a) (?:dam|levee)\b.*failure$/.test(causeIn(text, false) ?? "");

/**
 * For English readers, who have the bulletin's own words: those, no longer than `max`, and behind them the cause where they
 * don't name it (an emergency's headline does not, nor a line whose title says it). When there isn't room for both, the
 * words are cut.
 */
export function withCause(said: string, text: string, event: string, max: number): string {
  const [shown, cause] = [cutTo(said, max), causeIn(text, / Watch$/.test(event))];
  if (!cause || causeIn(shown, false)) return shown;
  const from = `${cause[0]!.toUpperCase()}${cause.slice(1)}.`;
  const before = cutTo(said, max - from.length - 2);
  return `${before}${/[.!…]$/.test(before) || !before ? "" : "."} ${from}`.trim();
}

/** One sentence, or "" where there's nothing to say beside the warning's name. `text`: the bulletin's line of what's coming, and its headline. */
export function floodSays(text: string, event: string, considerable: boolean, lang: Lang): string {
  const watch = / Watch$/.test(event);
  const scar = SCAR.exec(text)?.[1]?.trim();
  const more = [
    causeIn(text, watch),
    /\b(?:debris|mud) ?flows?\b|\bmud ?slides?\b/i.test(text) && "with flows of mud and debris",
    /\bscars?\b|\bburn area/i.test(text) && (scar ? "in the burned area of {name}" : "in a burned area"),
  ].filter((x) => !!x) as string[];
  const flash = /\bflash\b/i.test(`${event} ${text}`);
  const grave = !watch && /life.threatening/i.test(text);
  if (!more.length && !grave && !considerable) return "";
  const what = watch ? (flash ? "Flash flooding possible" : "Flooding possible") : grave ? (flash ? "Life-threatening flash flooding" : "Life-threatening flooding") : considerable ? "Considerable flash flooding" : flash ? "Flash flooding" : "Flooding here";
  const [first, ...rest] = more.map((key) => translate(lang, key, { name: scar ?? "" }));
  return `${translate(lang, what)}${first ? `${grave ? "," : ""} ${[first, ...rest].join(" ")}` : ""}.`;
}
