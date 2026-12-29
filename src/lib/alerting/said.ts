/**
 * What a notification takes from the bulletin itself: what's coming, in the weather service's own words, and when a
 * tornado is at somebody's town. Android has the same in Said.java, and told-what-to-do-checks.json holds both to the
 * same answers: change them together.
 */
import { calledEvent } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { headlineOf } from "../statement-headline";

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** All that may follow the name in a headline that says no more than the title and the end do. */
const TIMES = /^(?:[^a-z]|(?:in|effect|remains?|is|now|issued|until|from|to|through|at|on|and|has|been|extended|this|today|tonight|tomorrow|early|late|evening|morning|afternoon|night|midnight|noon|further|notice|am|pm|[aecmph][sd]t|ak[sd]t|chst|(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december)\b)*$/;

/** One line for several products, as those for hurricanes have it: "HURRICANE WARNING IN EFFECT... ...STORM SURGE WARNING REMAINS IN EFFECT". */
const LISTED = /^[a-z][a-z ]*? (?:warning|watch|advisory|statement)\b(.*)$/;
const onlyLists = (h: string) => {
  const parts = h.split(/\.{2,}/).map((s) => s.trim()).filter(Boolean);
  return parts.length > 1 && parts.every((p) => TIMES.test((LISTED.exec(p)?.[1] ?? "more").replace(/ is cancelled$/, "")));
};

/** The name of an alert, as a headline has it. */
const NAMES = /\b(?:tornado|severe thunderstorm|flash flood|flood|coastal flood|lakeshore flood|storm surge|high surf|rip current|beach hazards|high wind|extreme wind|lake wind|wind|wind chill|extreme cold|cold weather|extreme heat|excessive heat|heat|winter storm|winter weather|ice storm|blizzard|snow squall|lake effect snow|freeze|frost|freezing fog|dense fog|dense smoke|dust storm|blowing dust|red flag|fire weather|air quality|hurricane|tropical storm|gale|storm|small craft|avalanche|tsunami) (?:warning|watch|advisory|statement)\b/;

/** Whether a headline only repeats the name and the times: "TROPICAL STORM WARNING IN EFFECT", "Tornado Warning issued May 20 at 3:00PM CDT until 3:45PM CDT by NWS Norman OK". "place": it also says where. A bulletin for several alerts has one headline for all: where that names others and not this one, it says nothing of this one ("all"). */
export function repeats(headline: string, a: Pick<WeatherAlert, "event" | "tags">): "all" | "place" | null {
  const h = oneLine(headline).toLowerCase().replace(/^[. ]+|[. ]+$/g, "").replace(/^(?:this is )?(?:the|an?) /, "").replace(/ by nws .*$/, "");
  for (const name of new Set([calledEvent(a), a.event].map((n) => n.toLowerCase()))) {
    if (!h.startsWith(name)) continue;
    const rest = h.slice(name.length);
    if (TIMES.test(rest)) return "all";
    // Which valley has the emergency is news. Which part of the county has the warning isn't: this place is in it.
    const at = rest.indexOf(" for ");
    if (name === a.event.toLowerCase() && at >= 0 && TIMES.test(rest.slice(0, at))) return "place";
  }
  // Only of one whose headlines have its name: an evacuation order's say what to do, and no name.
  if (NAMES.test(h) && NAMES.test(a.event.toLowerCase()) && ![calledEvent(a), a.event].some((n) => h.includes(n.toLowerCase()))) return "all";
  return onlyLists(h) ? "place" : null;
}

const WHAT = [/\* WHAT\.{3} ?(.*?)(?= \* |$)/, /HAZARD\.{3} ?(.*?)(?= (?:SOURCE|IMPACT)\.{3}| \* |$)/];
/** Tropical storms and hurricanes have it in a list. */
const WIND = /Peak Wind Forecast: (\d+)-(\d+ mph.*?)(?= - | \* |$)/;

/** How high the sea comes, in feet above the ground: in the bulletin, or as `whatIn` has said it (a push message carries only that). */
const SURGE = /Peak Storm Surge Inundation: The potential for (?:(\d+)(?:-| to )|up to )(\d+) feet above ground|^Water (?:(\d+) to|up to) (\d+) feet above ground/;
export function surgeIn(a: Pick<WeatherAlert, "event" | "headline" | "description">): { low?: string; high: string } | null {
  if (a.event !== "Storm Surge Warning") return null;
  const m = SURGE.exec(oneLine(a.description)) ?? SURGE.exec(oneLine(a.headline ?? ""));
  return m && { low: m[1] ?? m[3], high: (m[2] ?? m[4])! };
}
export const surgeSays = (s: { low?: string }) => (s.low ? "Water {low} to {high} feet above ground possible near the coast." : "Water up to {high} feet above ground possible near the coast.");

/** The bulletin's own line of what's coming; "" when it has none. One for several products has a sentence for each: "For the Coastal Flood Warning, ...". */
export function whatIn(description: string, event: string): string {
  const text = oneLine(description);
  for (const re of WHAT) {
    const said = re.exec(text)?.[1]?.trim();
    if (!said) continue;
    const parts = said.split(/(?=For the [A-Z])/);
    return (parts.find((p) => p.startsWith(`For the ${event}`)) ?? said).trim();
  }
  const surge = surgeIn({ event, headline: null, description });
  if (event === "Storm Surge Warning") return surge ? surgeSays(surge).replace("{low}", surge.low ?? "").replace("{high}", surge.high) : "";
  const wind = WIND.exec(text);
  return wind ? `Winds ${wind[1]} to ${wind[2]}.` : "";
}

/** The storms that last for days. An update can say that it's worse than the first bulletin did. */
const SNOW = /^(?:Blizzard|Winter Storm|Ice Storm|Lake Effect Snow) Warning$/;
const GRAVE = /life[- ]threatening/i;
/** What stays when there isn't room for all of it: that the roads are closed to everybody, and what threatens lives. */
function gravest(what: string, a: Pick<WeatherAlert, "event" | "description">): string {
  if (!SNOW.test(a.event)) return what;
  const parts = what.replace(/([a-z)]\.) (?=[A-Z])/g, "$1\n").split("\n");
  const grave = parts.filter((p) => GRAVE.test(p));
  return [/\btravel will be impossible\b/i.test(oneLine(a.description)) && !/impossible/i.test(what) && "Travel will be impossible.", ...grave, ...parts.filter((p) => !grave.includes(p))].filter(Boolean).join(" ");
}

const MILDER = /\bBLIZZARD WARNING (?:IS|HAS BEEN|WAS) REPLACED BY AN? (?:WINTER STORM|LAKE EFFECT SNOW) WARNING\b/i;

/** "BLIZZARD WARNING IS REPLACED BY A WINTER STORM WARNING", where the bulletin says so and the new one is the milder; "" otherwise, and where that one threatens lives itself. */
export function milderIn(a: Pick<WeatherAlert, "event" | "headline" | "description">): string {
  const text = oneLine(`${a.headline ?? ""} ${a.description}`);
  return SNOW.test(a.event) && a.event !== "Blizzard Warning" && !GRAVE.test(text) ? (MILDER.exec(text)?.[0] ?? "") : "";
}

/** Whether it takes the place of a worse one that was told of here (`told`: the events, "2022.KBUF.BZ.W.0001@home"). Then nobody has to be woken: it got better. Nor for an order that is lifted. */
export const isMilder = (a: Parameters<typeof milderIn>[0] & Pick<WeatherAlert, "order">, told: Record<string, number>, place: string): boolean => a.order?.is === "lifted" || (!!milderIn(a) && Object.keys(told).some((k) => k.includes(".BZ.W.") && k.endsWith(`@${place}`)));

/** What a warning's notification says after the times. */
export function detailOf(a: Pick<WeatherAlert, "event" | "tags" | "headline" | "description" | "areaDesc" | "order">): string {
  // What is ordered, or lifted: above it such a message has who sends it.
  if (a.order) return `${a.order.says}.`;
  const headline = oneLine(headlineOf(a));
  const same = headline ? repeats(headline, a) : "all";
  // "Life threatening flash flooding. Thunderstorms producing flash flooding in and around the Museum Fire scar." is one sentence.
  const what = same ? gravest(whatIn(a.description, a.event), a).replace(/^(life.threatening flash flooding)\. (Thunderstorms|Heavy rain) producing flash flooding\b/i, (_, grave: string, by: string) => `${grave} caused by ${by.toLowerCase()}`) : "";
  return what || (same === "all" ? "" : headline) || oneLine(a.areaDesc || "");
}

/** "Flash Flood Warning for... An Ice Jam Break in... Southwestern Valley County": what it is for, where that's more than a place. */
const TITLE = /\bflood warning for\.\.\. ?(an? [^.*]{3,90}?) in\.\.\./i;

/** All that a flood's bulletin says of what's coming: its own line, the headline, which an emergency has in its place, and last its title: that says "A Dam Failure" also of one that is only about to. */
export function floodLine(a: Parameters<typeof detailOf>[0], headline = true): string {
  const [title, what, said] = [TITLE.exec(oneLine(a.description))?.[1], whatIn(a.description, a.event), detailOf(a)];
  return [what, headline && said !== what && said, title && `${title}.`].filter(Boolean).join("\n");
}

/** No longer than `max`: whole sentences where they fit. */
export function cutTo(text: string, max: number): string {
  if (text.length <= max) return text;
  const whole = /^.*[a-z)][.!](?= [A-Z])/.exec(text.slice(0, max + 2))?.[0];
  return whole && whole.length >= 25 && whole.length <= max ? whole : `${text.slice(0, max - 3)}…`;
}

const NEAR = /\b(TORNADO|STORM)(?:E?S)? WILL BE NEAR\.{3}\s*([\s\S]*?)(?:\n\s*\n|$)/i;
const OFFSETS: Record<string, number> = { AST: -4, EST: -5, EDT: -4, CST: -6, CDT: -5, MST: -7, MDT: -6, PST: -8, PDT: -7, AKST: -9, AKDT: -8, HST: -10, CHST: 10, SST: -11 };

/** The bulletin's list of where the tornado will be when, as sent; "" without one. */
export const nearIn = (description: string): string => NEAR.exec(description.replace(/\r/g, ""))?.[0].trim() ?? "";

/**
 * When the weather service says the tornado is near this very town, or null: never worked out by us, and
 * nothing that's past. The town has to stand in the list by its own name: "6 miles south of Mayfield" is another place.
 */
export function nearAt(a: Pick<WeatherAlert, "description" | "sent">, place: string, now: number): { tornado: boolean; at: number } | null {
  const list = NEAR.exec(a.description.replace(/\r/g, ""));
  const town = place.split(",")[0]!.trim().toLowerCase();
  const sent = Date.parse(a.sent);
  if (!list || !town || !Number.isFinite(sent)) return null;
  for (const m of oneLine(list[2]!).matchAll(/(.+?) (?:around|by|at) (\d{1,2}?)(\d\d)? ([AP]M) ([A-Z]{2,4})\b\.?/gi)) {
    if (!m[1]!.split(/\.{3}|,| and /i).some((name) => name.trim().toLowerCase() === town)) continue;
    const off = OFFSETS[m[5]!.toUpperCase()];
    if (off == null) return null;
    const pad = (n: number) => String(n).padStart(2, "0");
    const clock = `T${pad((Number(m[2]) % 12) + (/p/i.test(m[4]!) ? 12 : 0))}:${m[3] ?? "00"}:00${off < 0 ? "-" : "+"}${pad(Math.abs(off))}:00`;
    const day = (at: number) => new Date(at + off * 3_600_000).toISOString().slice(0, 10) + clock;
    // Said before midnight for after it.
    const iso = Date.parse(day(sent)) < sent - 3_600_000 ? day(sent + 86_400_000) : day(sent);
    const at = Date.parse(iso);
    return at > now && at - sent < 3 * 3_600_000 ? { tornado: /tornado/i.test(list[1]!), at } : null;
  }
  return null;
}
