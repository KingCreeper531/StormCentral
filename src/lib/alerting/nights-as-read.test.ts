import { afterEach, describe, expect, it, vi } from "vitest";
import "../i18n/all";
import { normalizeAlerts, type RawAlertFeature } from "../alerts";
import { UNIT_PRESETS } from "../weather/units";
import { checkWarnings, type EngineIO } from "./engine";
import nights from "./nights-as-read.json";
import type { AppNotification, WatchConfig } from "./types";

/**
 * Five times as somebody there would have found them on their phone, with today's code: the weather service's own
 * bulletins go in, look by look, and the list comes out. Read it as that person when you change it: what is too much,
 * what is missing, what is unclear?
 *
 *   SOUND   a notification with a sound      silent  one without
 *   now     its words changed, silently      gone    it went away
 *
 * nights-as-read.json has every warning (no watches, no advisories) that held at the place, as the Iowa Environmental
 * Mesonet's archive keeps the texts. The headline without one of its own is put together as api.weather.gov does it.
 */
interface Bulletin {
  sent: string;
  event: string;
  vtec: string;
  /** Several warnings in one bulletin, as those for hurricanes are: api.weather.gov makes an alert of each, all with the whole text. */
  events?: Pick<Bulletin, "event" | "vtec" | "over">[];
  /** It ended, or left the place. */
  over?: boolean;
  onset?: string;
  expires?: string;
  ends?: string | null;
  headline?: string;
  description?: string;
  parameters?: Record<string, string[]>;
  outline?: [lat: number, lon: number][];
}
interface Night {
  place: { name: string; lat: number; lon: number };
  zone: string;
  from: string;
  to: string;
  bulletins: Bulletin[];
}

/** An open page looks this often. */
const LOOK_MS = 2 * 60_000;
const eventIn = (vtec: string) => vtec.split(".").slice(2, 6).join(".");
const asListed = (b: Bulletin): RawAlertFeature =>
  ({
    geometry: b.outline ? { type: "Polygon", coordinates: [[...b.outline, b.outline[0]!].map(([lat, lon]) => [lon, lat])] } : null,
    properties: { ...b, id: `${eventIn(b.vtec)}-${b.sent}`, effective: b.sent, messageType: "Alert", severity: "Severe", areaDesc: "", parameters: { ...b.parameters, VTEC: [b.vtec] } },
  }) as unknown as RawAlertFeature;

async function phoneOf({ place, zone, from, to, bulletins: sent }: Night): Promise<string[]> {
  const bulletins = sent.flatMap((b) => b.events?.map((e) => ({ ...b, ...e })) ?? [b]);
  const cfg = { settings: { enabled: true, level: "warnings", watchCurrent: false, custom: false }, places: [{ id: "home", ...place }], rules: [], units: UNIT_PRESETS.imperial, clock: "12", drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;
  process.env.TZ = zone;
  const kv = new Map<string, string>();
  const screen = new Map<number, AppNotification>();
  const list: string[] = [];
  let now = Date.parse(from);
  const said = (what: string, n: AppNotification, body = n.body) => {
    const at = new Date(now).toLocaleString("en-US", { timeZone: zone, weekday: "short", hour: "numeric", minute: "2-digit" }).replace(/\s/g, " ");
    list.push(`${at}  ${what}  ${n.title.replace(`: ${place.name}`, "")}${body && ` | ${body.replace(/\s/g, " ")}`}`);
  };
  const io = {
    now: () => now,
    listAt: () => now,
    kvGet: (k: string) => kv.get(k) ?? null,
    kvSet: (k: string, v: string) => void kv.set(k, v),
    fetchAlerts: async () => {
      const newest = new Map(bulletins.filter((b) => Date.parse(b.sent) <= now).map((b) => [eventIn(b.vtec), b]));
      // As its list does it: one with an end is on it to that end, any other until its bulletin runs out (noteRuns in told-more.ts).
      const on = [...newest.values()].filter((b) => !b.over && Date.parse(b.ends ?? b.expires!) > now);
      return normalizeAlerts(on.map(asListed), now);
    },
    notify: async (n: AppNotification) => {
      screen.set(n.id, n);
      said(n.silent ? "silent" : "SOUND", n);
      return true;
    },
    replace: async (id: number, n: AppNotification | null) => {
      const before = screen.get(id);
      if (before && !n) {
        screen.delete(id);
        said("gone", before, "");
      } else if (before && n && (before.title !== n.title || before.body !== n.body)) {
        screen.set(id, n);
        said("now", n);
      }
      return true;
    },
  } as unknown as EngineIO;
  for (; now <= Date.parse(to); now += LOOK_MS) {
    vi.setSystemTime(now);
    await checkWarnings(cfg, io);
  }
  return list;
}

describe("the phone's list, the next morning", () => {
  afterEach(() => void vi.useRealTimers());
  const read = (name: keyof typeof nights) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    return phoneOf(nights[name] as unknown as Night);
  };

  // The bulletin of the first emergency, Friday 5:30 AM, says "SEEK HIGHER GROUND NOW!".
  it("Asheville, September 25 to 29, 2024: Helene, beside the Swannanoa River", async () => {
    expect(await read("Asheville")).toEqual([
      "Wed 5:00 PM  SOUND  Flood Warning | Moderate flooding forecast: Swannanoa River at Biltmore. The water is expected to rise. Some buildings and roads near the river can be under water. From Fri 2 AM until Sat 8 AM. Never drive or walk through water on a road.",
      "Wed 5:06 PM  SOUND  Tropical Storm Warning | Until further notice. TROPICAL STORM WARNING IN EFFECT",
      "Wed 6:12 PM  SOUND  Flash Flood Warning | Until 11:15 PM. Flash Flood Warning issued September 25 at 6:12PM EDT until September 25 at 11:15PM EDT by NWS Greenville-Spartanburg SC",
      "Wed 11:00 PM  now  Tropical Storm Warning | Until further notice. TROPICAL STORM WARNING REMAINS IN EFFECT",
      "Wed 11:16 PM  gone  Flash Flood Warning",
      "Thu 1:12 AM  now  Flood Warning | Moderate flooding forecast: Swannanoa River at Biltmore. The water is expected to rise. Some buildings and roads near the river can be under water. From 8 PM until Sat 8 AM. Never drive or walk through water on a road.",
      "Thu 3:30 AM  now  Flood Warning | Moderate flooding forecast: Swannanoa River at Biltmore. Some buildings and roads near the river can be under water. From 8 PM until Sat 8 AM. Never drive or walk through water on a road.",
      "Thu 12:44 PM  SOUND  Flood Warning | Major flooding forecast: Swannanoa River at Biltmore. Highest early tomorrow afternoon. Many buildings and roads can be under water. Until Sun 2:30 AM. Never drive or walk through water on a road.",
      "Thu 12:44 PM  gone  Flood Warning",
      "Thu 9:02 PM  SOUND  Flash Flood Warning | Until Fri 2 AM. Flash Flood Warning issued September 26 at 9:02PM EDT until September 27 at 2:00AM EDT by NWS Greenville-Spartanburg SC",
      "Fri 12:00 AM  now  Flood Warning | Major flooding forecast: Swannanoa River at Biltmore. Highest early this afternoon. Many buildings and roads can be under water. Until Sun 2:30 AM. Never drive or walk through water on a road.",
      "Fri 12:00 AM  now  Flash Flood Warning | Until 2 AM. Flash Flood Warning issued September 26 at 9:02PM EDT until September 27 at 2:00AM EDT by NWS Greenville-Spartanburg SC",
      "Fri 1:38 AM  now  Flash Flood Warning | Until 4 AM. Flash Flood Warning issued September 27 at 1:38AM EDT until September 27 at 4:00AM EDT by NWS Greenville-Spartanburg SC",
      "Fri 3:16 AM  SOUND  Flash Flood Warning | Considerable. Until 8:15 AM. Flash Flood Warning issued September 27 at 3:16AM EDT until September 27 at 8:15AM EDT by NWS Greenville-Spartanburg SC",
      "Fri 3:30 AM  gone  Flash Flood Warning",
      "Fri 5:30 AM  SOUND  Flash Flood Emergency | Particularly dangerous situation. Until 1:15 PM. FLASH FLOOD EMERGENCY FOR SWANNANOA RIVER VALLEY BELOW NORTH FORK RESERVOIR",
      "Fri 7:58 AM  SOUND  Flash Flood Emergency | Particularly dangerous situation. Until 1:45 PM. FLASH FLOOD EMERGENCY FOR BUNCOMBE COUNTY",
      "Fri 8:16 AM  gone  Flash Flood Warning",
      "Fri 9:48 AM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. Highest this afternoon. Many buildings and roads can be under water. Until Sun 2:30 AM. Never drive or walk through water on a road.",
      "Fri 11:12 AM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. Highest this afternoon. Many buildings and roads can be under water. Until Sun 5:40 AM. Never drive or walk through water on a road.",
      "Fri 1:16 PM  gone  Flash Flood Emergency",
      "Fri 1:38 PM  silent  Flood Warning | Until 6:45 PM. FLOOD WARNING IN EFFECT UNTIL 645 PM EDT THIS EVENING",
      "Fri 1:40 PM  gone  Flash Flood Emergency",
      "Fri 2:30 PM  gone  Tropical Storm Warning",
      "Fri 6:00 PM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. Many buildings and roads can be under water. Until Sun 5:40 AM. Never drive or walk through water on a road.",
      "Fri 6:42 PM  now  Flood Warning | Until Sat 1:45 AM. FLOOD WARNING NOW IN EFFECT UNTIL 145 AM EDT SATURDAY",
      "Fri 9:30 PM  now  Flood Warning | Until Sat 7 AM. FLOOD WARNING NOW IN EFFECT UNTIL 7 AM EDT SATURDAY",
      "Fri 11:10 PM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. The water is expected to fall, but it's still high. Many buildings and roads can be under water. Until Sat 2 PM. Never drive or walk through water on a road.",
      "Sat 12:00 AM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. The water is expected to fall, but it's still high. Many buildings and roads can be under water. Until 2 PM. Never drive or walk through water on a road.",
      "Sat 12:00 AM  now  Flood Warning | Until 7 AM. FLOOD WARNING NOW IN EFFECT UNTIL 7 AM EDT SATURDAY",
      "Sat 6:58 AM  gone  Flood Warning",
      "Sat 1:50 PM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. The water is expected to fall, but it's still high. Many buildings and roads can be under water. Until Sun 1:08 PM. Never drive or walk through water on a road.",
      "Sun 12:00 AM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. The water is expected to fall, but it's still high. Many buildings and roads can be under water. Until 1:08 PM. Never drive or walk through water on a road.",
      "Sun 1:56 AM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. The water is expected to fall, but it's still high. Many buildings and roads can be under water. Until 1 PM. Never drive or walk through water on a road.",
    ]);
  }, 60_000);

  // The bulletin of 5:39 PM says "THIS STORM IS MOVING INTO THE CITY OF JOPLIN". They had no tags then: today it would say "observed", and ring.
  it("Joplin, May 22, 2011: at the hospital", async () => {
    expect(await read("Joplin")).toEqual([
      "Sun 5:18 PM  SOUND  Tornado Warning | Until 6 PM. Tornado Warning issued May 22 at 5:17PM CDT until May 22 at 6:00PM CDT by NWS Springfield MO",
      "Sun 5:30 PM  now  Tornado Warning | Until 6 PM. A TORNADO WARNING REMAINS IN EFFECT UNTIL 600 PM CDT FOR NORTHWESTERN NEWTON...SOUTHWESTERN JASPER AND SOUTHEASTERN CHEROKEE COUNTIES",
      "Sun 5:48 PM  SOUND  Tornado Warning | Until 6:30 PM. Tornado Warning issued May 22 at 5:48PM CDT until May 22 at 6:30PM CDT by NWS Springfield MO",
      "Sun 5:54 PM  SOUND  Flash Flood Warning | Until midnight tonight. Tornado Warning also in effect. Shelter on the lowest floor that stays dry. Flash Flood Warning issued May 22 at 5:53PM CDT until May 23 at 12:00AM CDT by NWS Springfield MO",
      "Sun 5:54 PM  now  Tornado Warning | Until 6 PM. Flash Flood Warning also in effect. Lowest floor that stays dry, away from windows. A TORNADO WARNING REMAINS IN EFFECT UNTIL 600 PM CDT FOR NORTHWESTERN NEWTON...SOUTHWESTERN JASPER AND SOUTHEASTERN CHEROKEE COUNTIES",
      "Sun 5:54 PM  now  Tornado Warning | Until 6:30 PM. Flash Flood Warning also in effect. Lowest floor that stays dry, away from windows. Tornado Warning issued May 22 at 5:48PM CDT until May 22 at 6:30PM CDT by NWS Springfield MO",
      "Sun 6:00 PM  gone  Tornado Warning",
      "Sun 6:02 PM  now  Tornado Warning | Until 6:30 PM. Flash Flood Warning also in effect. Lowest floor that stays dry, away from windows. A TORNADO WARNING REMAINS IN EFFECT UNTIL 630 PM CDT FOR SOUTHWESTERN LAWRENCE...NORTHERN NEWTON AND SOUTHERN JASPER COUNTIES",
      "Sun 6:20 PM  now  Flash Flood Warning | Until midnight tonight. Flash Flood Warning issued May 22 at 5:53PM CDT until May 23 at 12:00AM CDT by NWS Springfield MO",
      "Sun 6:22 PM  gone  Tornado Warning",
      "Sun 11:50 PM  gone  Flash Flood Warning",
    ]);
  }, 60_000);

  // The bulletin of 9:05 PM says "Mayfield around 930 PM CST", that of 9:26 PM "observed over Mayfield".
  it("Mayfield, December 10, 2021: in the dark", async () => {
    expect(await read("Mayfield")).toEqual([
      "Fri 9:06 PM  SOUND  Tornado Warning | Particularly dangerous situation. Tornado observed. Until 9:45 PM. Tornado Warning issued December 10 at 9:05PM CST until December 10 at 9:45PM CST by NWS Paducah KY",
      "Fri 9:26 PM  SOUND  Tornado Emergency | Tornado observed. Until 10:15 PM. TORNADO EMERGENCY FOR Mayfield",
      "Fri 9:38 PM  gone  Tornado Emergency",
      "Fri 9:46 PM  gone  Tornado Warning",
    ]);
  }, 60_000);

  // On Friday at 6:25 PM the bulletin first speaks of "life threatening conditions" and "Travel will be impossible".
  it("Buffalo, December 21 to 26, 2022: the blizzard", async () => {
    expect(await read("Buffalo")).toEqual([
      "Wed 1:44 PM  SOUND  Lakeshore Flood Warning | From Fri 7 AM until Sat 7 PM. LAKESHORE FLOOD WARNING IN EFFECT FROM 7 AM FRIDAY TO 7 PM EST SATURDAY",
      "Wed 8:48 PM  now  Lakeshore Flood Warning | From Fri 7 AM until Sat 7 PM. LAKESHORE FLOOD WARNING REMAINS IN EFFECT FROM 7 AM FRIDAY TO 7 PM EST SATURDAY",
      "Thu 3:54 AM  SOUND  Blizzard Warning | From Fri 7 AM until Sun 7 AM. BLIZZARD WARNING IN EFFECT FROM 7 AM FRIDAY TO 7 AM EST SUNDAY",
      "Thu 11:28 AM  now  Blizzard Warning | From Fri 7 AM until Sun 7 AM. BLIZZARD WARNING REMAINS IN EFFECT FROM 7 AM FRIDAY TO 7 AM EST SUNDAY",
      "Fri 12:00 AM  now  Lakeshore Flood Warning | From 7 AM until Sat 7 PM. LAKESHORE FLOOD WARNING REMAINS IN EFFECT FROM 7 AM FRIDAY TO 7 PM EST SATURDAY",
      "Fri 12:00 AM  now  Blizzard Warning | From 7 AM until Sun 7 AM. BLIZZARD WARNING REMAINS IN EFFECT FROM 7 AM FRIDAY TO 7 AM EST SUNDAY",
      "Fri 2:26 AM  now  Lakeshore Flood Warning | From 7 AM until Sat 7 PM. LAKESHORE FLOOD WARNING REMAINS IN EFFECT FROM 7 AM THIS MORNING TO 7 PM EST SATURDAY",
      "Fri 2:36 AM  now  Blizzard Warning | From 7 AM until Sun 7 AM. BLIZZARD WARNING REMAINS IN EFFECT FROM 7 AM THIS MORNING TO 7 AM EST SUNDAY",
      "Fri 7:00 AM  now  Lakeshore Flood Warning | Until Sat 7 PM. LAKESHORE FLOOD WARNING REMAINS IN EFFECT FROM 7 AM THIS MORNING TO 7 PM EST SATURDAY",
      "Fri 7:00 AM  now  Blizzard Warning | Until Sun 7 AM. BLIZZARD WARNING REMAINS IN EFFECT FROM 7 AM THIS MORNING TO 7 AM EST SUNDAY",
      "Fri 9:56 AM  now  Blizzard Warning | Until Sun 7 AM. BLIZZARD WARNING REMAINS IN EFFECT UNTIL 7 AM EST SUNDAY",
      "Fri 12:20 PM  now  Lakeshore Flood Warning | Until Sat 7 PM. LAKESHORE FLOOD WARNING REMAINS IN EFFECT UNTIL 7 PM EST SATURDAY",
      "Sat 12:00 AM  now  Lakeshore Flood Warning | Until 7 PM. LAKESHORE FLOOD WARNING REMAINS IN EFFECT UNTIL 7 PM EST SATURDAY",
      "Sat 1:26 AM  now  Lakeshore Flood Warning | Until 7 PM. LAKESHORE FLOOD WARNING REMAINS IN EFFECT UNTIL 7 PM EST THIS EVENING",
      "Sat 6:24 AM  gone  Lakeshore Flood Warning",
      "Sun 12:00 AM  now  Blizzard Warning | Until 7 AM. BLIZZARD WARNING REMAINS IN EFFECT UNTIL 7 AM EST SUNDAY",
      "Sun 2:36 AM  now  Blizzard Warning | Until 7 AM. BLIZZARD WARNING REMAINS IN EFFECT UNTIL 7 AM EST THIS MORNING",
      "Sun 5:46 AM  SOUND  Winter Storm Warning | Until Mon 4 AM. BLIZZARD WARNING IS REPLACED BY A WINTER STORM WARNING WHICH IS IN EFFECT UNTIL 4 AM EST MONDAY",
      "Sun 5:48 AM  gone  Blizzard Warning",
      "Sun 12:44 PM  now  Winter Storm Warning | Until Mon 4 AM. WINTER STORM WARNING REMAINS IN EFFECT UNTIL 4 AM EST MONDAY",
      "Mon 12:00 AM  now  Winter Storm Warning | Until 4 AM. WINTER STORM WARNING REMAINS IN EFFECT UNTIL 4 AM EST MONDAY",
      "Mon 12:32 AM  now  Winter Storm Warning | Until 4 AM. WINTER STORM WARNING REMAINS IN EFFECT UNTIL 4 AM EST EARLY THIS MORNING",
      "Mon 3:44 AM  gone  Winter Storm Warning",
    ]);
  }, 60_000);

  // The bulletins' own words for the water, none of which is on this list: "5-8 feet above ground" on Monday, "8-12 feet"
  // and "historic" on Tuesday at 11:16 AM, "12-16 feet" on Wednesday at 7:07 AM, "12-18 feet" at 9:19. Until Tuesday night they
  // said "Leave immediately if evacuation orders are given for your area", from Wednesday at 5:27 AM on "Move to upper
  // floors to escape rising water if necessary". Between Tuesday 5:08 AM and Wednesday 10:46 AM nothing made a sound.
  it("Fort Myers Beach, September 26 to 29, 2022: Hurricane Ian", async () => {
    expect(await read("FortMyersBeach")).toEqual([
      "Mon 5:10 PM  SOUND  Storm Surge Warning | Until further notice. STORM SURGE WARNING IN EFFECT... ...TROPICAL STORM WARNING IN EFFECT... ...HURRICANE WATCH IN EFFECT",
      "Mon 5:10 PM  SOUND  Tropical Storm Warning | Until further notice. STORM SURGE WARNING IN EFFECT... ...TROPICAL STORM WARNING IN EFFECT... ...HURRICANE WATCH IN EFFECT",
      "Mon 11:16 PM  now  Storm Surge Warning | Until further notice. STORM SURGE WARNING REMAINS IN EFFECT... ...TROPICAL STORM WARNING REMAINS IN EFFECT... ...HURRICANE WATCH REMAINS IN EFFECT",
      "Mon 11:16 PM  now  Tropical Storm Warning | Until further notice. STORM SURGE WARNING REMAINS IN EFFECT... ...TROPICAL STORM WARNING REMAINS IN EFFECT... ...HURRICANE WATCH REMAINS IN EFFECT",
      "Tue 5:08 AM  SOUND  Hurricane Warning | Until further notice. HURRICANE WARNING IN EFFECT... ...STORM SURGE WARNING REMAINS IN EFFECT",
      "Tue 5:08 AM  now  Storm Surge Warning | Until further notice. HURRICANE WARNING IN EFFECT... ...STORM SURGE WARNING REMAINS IN EFFECT",
      "Tue 5:10 AM  gone  Tropical Storm Warning",
      "Tue 8:06 AM  now  Storm Surge Warning | Until further notice. HURRICANE WARNING REMAINS IN EFFECT... ...STORM SURGE WARNING REMAINS IN EFFECT",
      "Tue 8:06 AM  now  Hurricane Warning | Until further notice. HURRICANE WARNING REMAINS IN EFFECT... ...STORM SURGE WARNING REMAINS IN EFFECT",
      "Wed 10:46 AM  SOUND  Extreme Wind Warning | Until 12:45 PM. Extreme Wind Warning issued September 28 at 10:46AM EDT until September 28 at 12:45PM EDT by NWS Tampa Bay Ruskin FL",
      "Wed 12:46 PM  gone  Extreme Wind Warning",
      "Wed 3:04 PM  SOUND  Extreme Wind Warning | Until 6 PM. Extreme Wind Warning issued September 28 at 3:03PM EDT until September 28 at 6:00PM EDT by NWS Tampa Bay Ruskin FL",
      "Wed 6:00 PM  gone  Extreme Wind Warning",
      "Thu 5:10 AM  SOUND  Tropical Storm Warning | Until further notice. TROPICAL STORM WARNING IN EFFECT... ...STORM SURGE WARNING REMAINS IN EFFECT... ...HURRICANE WARNING IS CANCELLED",
      "Thu 5:10 AM  now  Storm Surge Warning | Until further notice. TROPICAL STORM WARNING IN EFFECT... ...STORM SURGE WARNING REMAINS IN EFFECT... ...HURRICANE WARNING IS CANCELLED",
      "Thu 5:12 AM  gone  Hurricane Warning",
      "Thu 8:26 AM  now  Tropical Storm Warning | Until further notice. TROPICAL STORM WARNING REMAINS IN EFFECT... ...STORM SURGE WARNING IS CANCELLED",
      "Thu 8:28 AM  gone  Storm Surge Warning",
      "Thu 11:32 AM  gone  Tropical Storm Warning",
    ]);
  }, 60_000);
});
