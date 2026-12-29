import { translate, type Lang } from "../i18n/core";

/**
 * What the bulletin's own line says of a flood, for those who don't read English: whether it threatens lives, and where the
 * water comes from. From a broken dam or an ice jam it comes without rain, and after the rain has stopped. That
 * thunderstorms or heavy rain cause it isn't said: nobody does anything else for it. Android has the same in
 * FloodCause.java, and flood-cause-checks.json holds both to the same answers: a new cause goes into all three.
 */

const BREAKS = "fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way";
/** The first that fits counts. */
export const CAUSES: readonly (readonly [says: RegExp, cause: string])[] = [
  [/\b(?:dam|reservoir|lake|flood ?gates?|spillway)\b.*\breleas|\breleas.*\b(?:dam|reservoir|lake)\b|\b(?:flood ?)?gates? open/i, "from water let out of a dam"],
  [/\b(?:levees?|dams?|dikes?)\b.*\bover-?topp|\bover-?topp.*\b(?:levees?|dams?|dikes?)\b/i, "from water going over a dam or levee"],
  [new RegExp(`\\b(?:levees?|dikes?)\\b.*\\b(?:${BREAKS})|\\b(?:${BREAKS}).*\\b(?:levees?|dikes?)\\b`, "i"), "from a levee failure"],
  [new RegExp(`\\bdams?\\b.*\\b(?:${BREAKS})|\\b(?:${BREAKS}).*\\bdams?\\b|\\b(?:failure|breach|collapse) of\\b(?!.*\\b(?:pipe|main|pump|drain|sewer|power|bridge|road))`, "i"), "from a dam failure"],
  // Then it comes down the river all at once.
  [/^(?!.*\b(?:may|might|could|if|possible|potential|likely)\b)(?:.*\bice[ -]?jams?\b.*\b(?:releas|br(?:eak|oke)|let go|g(?:a|i)v(?:e|ing) way|fail)|.*\b(?:releas|br(?:eak|oke)|let go|g(?:a|i)v(?:e|ing) way|fail).*\bice[ -]?jam)/i, "from an ice jam that let go"],
  [/\bice[ -]?jam/i, "from an ice jam"],
  [/\bglaci(?:er|al)/i, "from a glacial lake"],
  [/\bsnow ?-?melt|\bmelting (?:of )?(?:the )?snow/i, "from melting snow"],
];
const MAYBE = /\b(?:possible|potential|potentially|likely|may|might|could|threat|risk)\b/i;
const SOON = /\bimminent\b/i;
/** "...in and around the Museum Fire scar" */
const SCAR = /\bthe ((?:[A-Z][\w.'-]* )+?)(?:[Bb]urn )?[Ss]car\b/;

/** One sentence, or "" where there's nothing to say beside the warning's name. `line`: the bulletin's own of what's coming (`detailOf`). */
export function floodSays(line: string, event: string, considerable: boolean, lang: Lang): string {
  const over = /\bno longer\b/i.test(line);
  const watch = / Watch$/.test(event);
  const cause = over ? undefined : CAUSES.find(([says]) => says.test(line))?.[1];
  const breaks = cause === "from a levee failure" || cause === "from a dam failure";
  const how = !breaks ? "" : SOON.test(line) && !watch ? "imminent " : MAYBE.test(line) || watch ? "possible " : "";
  const scar = SCAR.exec(line)?.[1]?.trim();
  const more = [
    cause && cause.replace(/^from a (?=levee|dam f)/, (a) => (how === "imminent " ? "from an " : a) + how),
    /\b(?:debris|mud) ?flows?\b|\bmud ?slides?\b/i.test(line) && "with flows of mud and debris",
    /\bscars?\b/i.test(line) && (scar ? "in the burned area of {name}" : "in a burned area"),
  ].filter((x) => !!x) as string[];
  const flash = /\bflash\b/i.test(`${event} ${line}`);
  const grave = !watch && /life.threatening/i.test(line);
  if (!more.length && !grave && !considerable) return "";
  const what = watch ? (flash ? "Flash flooding possible" : "Flooding possible") : grave ? (flash ? "Life-threatening flash flooding" : "Life-threatening flooding") : considerable ? "Considerable flash flooding" : flash ? "Flash flooding" : "Flooding here";
  const [first, ...rest] = more.map((key) => translate(lang, key, { name: scar ?? "" }));
  return `${translate(lang, what)}${first ? `${grave ? "," : ""} ${[first, ...rest].join(" ")}` : ""}.`;
}
