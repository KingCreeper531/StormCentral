/**
 * On This Day: a historic storm on its anniversary, on the radar that saw it.
 * Each video is a different real event (its own place, year and story), so the
 * channel never posts the same video twice: the real NEXRAD scans from NOAA's
 * archive (radar-archive.ts) loop as the storm closes in on the town, then a
 * question ("can you spot the tornado?") and the answer in the data (the
 * debris signature, found by findFeatures), then the facts.
 *
 * Every fact and number in EVENTS comes from the page in its `source` (the NWS
 * office's event page), checked by hand when the event is added. Days without
 * an event in the catalog post nothing.
 *
 * SHORTS_HISTORY_DATE (YYYY-MM-DD) makes the video as if it were that day
 * (previews and tests); otherwise it's today in US Central time.
 */
import { findVolume, loadCase, type CaseData, type CaseGrid } from "../radar-archive";
import { DISCLAIMER, DISCLAIMER_ES, LINK_LINE, LINK_LINE_ES } from "../meta";
import type { Kind, Video } from "../video";

export interface HistoryEvent {
  id: string;
  /** The local date of the event (the anniversary), YYYY-MM-DD. */
  date: string;
  /** "The Mayfield tornado" / "El tornado de Mayfield". */
  name: string;
  nameEs: string;
  /** The radar that saw it ("KPAH", "Paducah"), and the local time zone. */
  site: string;
  radarName: string;
  zone: string;
  /** The scans to loop, UTC. */
  loop: { from: string; to: string };
  /** The scan of the hook and the reveal, UTC. */
  peak: string;
  /** The picture: centre and size, km (taller than wide for a Short). */
  view: { lat: number; lon: number; widthKm: number; heightKm: number };
  /** The town marked on the radar. */
  town: { name: string; lat: number; lon: number };
  /** "debris": the reveal shows the debris signature on correlation coefficient. */
  reveal?: "debris";
  /**
   * The narrator's lines (each fact from `source`): the hook follows "Five years ago today,",
   * then the loop, the answer to "Can you spot the tornado?", and one line per fact on the card.
   */
  lines: { hook: string; loop: string; reveal?: string; facts: [string, string, string] };
  /** Three numbers for the facts card, from `source`. */
  facts: { big: string; small: string; smallEs: string }[];
  /** One sentence for the description. */
  summary: string;
  summaryEs: string;
  source: { name: string; url: string };
}

export const EVENTS: HistoryEvent[] = [
  {
    id: "mayfield-2021",
    date: "2021-12-10",
    name: "The Mayfield tornado",
    nameEs: "El tornado de Mayfield",
    site: "KPAH",
    radarName: "Paducah",
    zone: "America/Chicago",
    loop: { from: "2021-12-11T02:47:00Z", to: "2021-12-11T03:30:00Z" },
    peak: "2021-12-11T03:30:00Z",
    view: { lat: 36.86, lon: -88.72, widthKm: 64, heightKm: 70 },
    town: { name: "Mayfield", lat: 36.7417, lon: -88.6367 },
    reveal: "debris",
    lines: {
      hook: "at 9:26 at night, a violent tornado hit Mayfield, Kentucky.",
      loop: "This is the real Paducah radar from that night, as the storm closed in on the town.",
      reveal: "Rain and hail show up red and pink here. That blue-green pocket isn't rain. It's debris: pieces of homes and trees, lofted by the tornado.",
      facts: [
        "An EF-4, with peak winds estimated at 190 miles per hour.",
        "On the ground for 165.7 miles.",
        "57 lives lost. The deadliest December tornado in U.S. history.",
      ],
    },
    facts: [
      { big: "EF-4", small: "190 mph peak winds", smallEs: "vientos máximos de 190 mph" },
      { big: "165.7 mi", small: "on the ground", smallEs: "de recorrido" },
      { big: "57", small: "lives lost", smallEs: "vidas perdidas" },
    ],
    summary:
      "On December 10, 2021, a violent EF-4 tornado tracked 165.7 miles across western Kentucky, reaching Mayfield at 9:26 p.m. and destroying much of its downtown. 57 people lost their lives, the most for any December tornado in U.S. history.",
    summaryEs:
      "El 10 de diciembre de 2021, un violento tornado EF-4 recorrió 165,7 millas por el oeste de Kentucky y llegó a Mayfield a las 9:26 p. m., destruyendo gran parte de su centro. 57 personas perdieron la vida, la mayor cifra de cualquier tornado de diciembre en Estados Unidos.",
    source: { name: "NWS Paducah", url: "https://www.weather.gov/pah/December-10th-11th-2021-Tornado" },
  },
];

const KM_PER_DEG = 111.32;
/** How often the loop takes a scan (the radar scans every 4-5 minutes in severe weather). */
const STEP_MS = 4.5 * 60_000;

/** Today's date in US Central time, YYYY-MM-DD. */
const centralToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(now);

/** The event whose anniversary is `day` (YYYY-MM-DD), if any. */
export function eventFor(day: string, events = EVENTS): HistoryEvent | null {
  return events.find((e) => e.date.slice(5) === day.slice(5) && e.date < day) ?? null;
}

const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
/** "5 YEARS AGO TODAY" on screen, "Five years ago today" spoken. */
export function yearsAgo(event: HistoryEvent, day: string) {
  const n = Number(day.slice(0, 4)) - Number(event.date.slice(0, 4));
  const word = n < NUMBERS.length ? NUMBERS[n]! : String(n);
  return { n, screen: `${n} ${n === 1 ? "YEAR" : "YEARS"} AGO TODAY`, spoken: `${word[0]!.toUpperCase()}${word.slice(1)} ${n === 1 ? "year" : "years"} ago today` };
}

/** The town's position on the picture, km from its centre (x east, y south), as CaseData's points. */
export function townKm(e: HistoryEvent) {
  const cosLat = Math.cos((e.view.lat * Math.PI) / 180);
  return { x: (e.town.lon - e.view.lon) * KM_PER_DEG * cosLat, y: -(e.town.lat - e.view.lat) * KM_PER_DEG };
}

/** The scan times to load: from `from` to `to` every STEP_MS, ending exactly at `to`. */
export function loopTimes(from: string, to: string, step = STEP_MS): string[] {
  const a = Date.parse(from), b = Date.parse(to), out: string[] = [];
  for (let t = b; t >= a; t -= step) out.unshift(new Date(t).toISOString());
  return out;
}

/** "Dec 10, 2021, 9:29 PM CST" (radar-archive's label) → "9:29 PM CST": the date is in the header. */
export const timeOnly = (label: string) => label.replace(/^[A-Z][a-z]{2} \d{1,2}, \d{4}, /, "");

const longDate = (d: string, locale: string) => new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

export const historyKind: Kind = async ({ env }) => {
  const day = (env.SHORTS_HISTORY_DATE || centralToday()).slice(0, 10);
  const event = eventFor(day);
  if (!event) {
    console.log(`On This Day: nothing in the catalog for ${day.slice(5)}.`);
    return [];
  }
  const spec = { site: event.site, ...event.view, place: event.town.name, zone: event.zone };
  // The loop: reflectivity only; the peak scan keeps its CC and the features found in it.
  // The radar scans every 5-6 minutes, so neighbouring loop times can land on the same volume: each loads once.
  const loaded = new Map<string, Promise<CaseData>>();
  const scan = async (time: string) => {
    const key = await findVolume(event.site, time);
    if (!loaded.has(key)) loaded.set(key, loadCase({ ...spec, time }));
    return { key, data: await loaded.get(key)! };
  };
  const frames: { time: string; label: string; ref: CaseGrid }[] = [];
  const seen = new Set<string>();
  for (const time of loopTimes(event.loop.from, event.loop.to)) {
    const { key, data } = await scan(time);
    if (seen.has(key) || !data.grids.ref) continue;
    seen.add(key);
    frames.push({ time: data.time, label: timeOnly(data.label), ref: data.grids.ref });
  }
  const peak = (await scan(event.peak)).data;
  return [historyVideo(event, day, frames, peak)];
};

export function historyVideo(event: HistoryEvent, day: string, frames: { time: string; label: string; ref: CaseGrid }[], peak: CaseData): Video {
  const ago = yearsAgo(event, day);
  const when = longDate(event.date, "en-US");
  return {
    key: `history-${event.id}`,
    template: "history.html",
    data: {
      ago: ago.screen,
      agoSpoken: ago.spoken,
      name: event.name,
      date: when,
      site: event.site,
      radarName: event.radarName,
      town: { name: event.town.name, ...townKm(event) },
      view: { widthKm: event.view.widthKm, heightKm: event.view.heightKm, res: peak.res },
      radar: peak.radar,
      frames,
      peak: { label: timeOnly(peak.label), ref: peak.grids.ref, cc: peak.grids.cc, points: peak.points },
      reveal: event.reveal ?? null,
      lines: event.lines,
      facts: event.facts.map(({ big, small }) => ({ big, small })),
      source: event.source.name,
    },
    title: `${event.name}: ${ago.n} years ago today, on radar #shorts`.slice(0, 100),
    description: [
      `${event.summary}`,
      "",
      `This is the real ${event.site} radar from that night (NOAA's NEXRAD archive).`,
      `Source: ${event.source.name}, ${event.source.url}`,
      "",
      LINK_LINE,
      "",
      DISCLAIMER,
    ].join("\n"),
    tags: ["tornado", "weather history", "on this day", "radar", event.town.name, "storm", "severe weather", "NEXRAD"],
    es: {
      title: `${event.nameEs}: hace ${ago.n} años, en el radar #shorts`.slice(0, 100),
      description: [event.summaryEs, "", `Es el radar real ${event.site} de esa noche (archivo NEXRAD de la NOAA).`, `Fuente: ${event.source.name}, ${event.source.url}`, "", LINK_LINE_ES, "", DISCLAIMER_ES].join("\n"),
    },
    playlist: "On This Day in Weather",
  };
}
