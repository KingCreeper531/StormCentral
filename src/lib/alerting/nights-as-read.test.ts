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
      "Wed 5:06 PM  SOUND  Tropical Storm Warning | Until further notice. Winds 20 to 30 mph with gusts to 50 mph.",
      "Wed 6:12 PM  SOUND  Flash Flood Warning | Move to higher ground now. Until 11:15 PM. Flash flooding caused by thunderstorms.",
      "Wed 11:00 PM  now  Tropical Storm Warning | Until further notice. Winds 25 to 35 mph with gusts to 55 mph.",
      "Wed 11:16 PM  gone  Flash Flood Warning",
      "Thu 1:12 AM  now  Flood Warning | Moderate flooding forecast: Swannanoa River at Biltmore. The water is expected to rise. Some buildings and roads near the river can be under water. From 8 PM until Sat 8 AM. Never drive or walk through water on a road.",
      "Thu 3:30 AM  now  Flood Warning | Moderate flooding forecast: Swannanoa River at Biltmore. Some buildings and roads near the river can be under water. From 8 PM until Sat 8 AM. Never drive or walk through water on a road.",
      "Thu 5:04 AM  now  Tropical Storm Warning | Until further notice. Winds 25 to 35 mph with gusts to 65 mph.",
      "Thu 12:44 PM  SOUND  Flood Warning | Major flooding forecast: Swannanoa River at Biltmore. Highest early tomorrow afternoon. Many buildings and roads can be under water. Until Sun 2:30 AM. Never drive or walk through water on a road.",
      "Thu 12:44 PM  gone  Flood Warning",
      "Thu 5:10 PM  now  Tropical Storm Warning | Until further notice. Winds 25 to 35 mph with gusts to 70 mph.",
      "Thu 9:02 PM  SOUND  Flash Flood Warning | Move to higher ground now. Until Fri 2 AM. Flash flooding caused by heavy rain.",
      "Thu 10:44 PM  now  Tropical Storm Warning | Until further notice. Winds 25 to 35 mph with gusts to 75 mph.",
      "Fri 12:00 AM  now  Flood Warning | Major flooding forecast: Swannanoa River at Biltmore. Highest early this afternoon. Many buildings and roads can be under water. Until Sun 2:30 AM. Never drive or walk through water on a road.",
      "Fri 12:00 AM  now  Flash Flood Warning | Move to higher ground now. Until 2 AM. Flash flooding caused by heavy rain.",
      "Fri 1:38 AM  now  Flash Flood Warning | Move to higher ground now. Until 4 AM. Flash flooding caused by heavy rain.",
      "Fri 3:16 AM  SOUND  Flash Flood Warning | Move to higher ground now. Until 8:15 AM. Considerable flash flooding. Life threatening flash flooding. Thunderstorms producing flash flooding.",
      "Fri 3:30 AM  gone  Flash Flood Warning",
      "Fri 4:34 AM  now  Tropical Storm Warning | Until further notice. Winds 30 to 40 mph with gusts to 75 mph.",
      "Fri 5:30 AM  SOUND  Flash Flood Emergency | Move to higher ground now. Until 1:15 PM. Particularly dangerous situation. FLASH FLOOD EMERGENCY FOR SWANNANOA RIVER VALLEY BELOW NORTH FORK RESERVOIR",
      "Fri 7:58 AM  SOUND  Flash Flood Emergency | Move to higher ground now. Until 1:45 PM. Particularly dangerous situation. FLASH FLOOD EMERGENCY FOR BUNCOMBE COUNTY",
      "Fri 8:16 AM  gone  Flash Flood Warning",
      "Fri 9:48 AM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. Highest this afternoon. Many buildings and roads can be under water. Until Sun 2:30 AM. Never drive or walk through water on a road.",
      "Fri 11:10 AM  now  Tropical Storm Warning | Until further notice. Winds 25 to 35 mph with gusts to 60 mph.",
      "Fri 11:12 AM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. Highest this afternoon. Many buildings and roads can be under water. Until Sun 5:40 AM. Never drive or walk through water on a road.",
      "Fri 1:16 PM  gone  Flash Flood Emergency",
      "Fri 1:38 PM  silent  Flood Warning | Until 6:45 PM. Flooding caused by excessive rainfall is ongoing.",
      "Fri 1:40 PM  gone  Flash Flood Emergency",
      "Fri 2:30 PM  gone  Tropical Storm Warning",
      "Fri 6:00 PM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. Many buildings and roads can be under water. Until Sun 5:40 AM. Never drive or walk through water on a road.",
      "Fri 6:42 PM  now  Flood Warning | Until Sat 1:45 AM. Flooding caused by excessive rainfall is ongoing.",
      "Fri 9:30 PM  now  Flood Warning | Until Sat 7 AM. Flooding caused by excessive runoff continues.",
      "Fri 11:10 PM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. The water is expected to fall, but it's still high. Many buildings and roads can be under water. Until Sat 2 PM. Never drive or walk through water on a road.",
      "Sat 12:00 AM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. The water is expected to fall, but it's still high. Many buildings and roads can be under water. Until 2 PM. Never drive or walk through water on a road.",
      "Sat 12:00 AM  now  Flood Warning | Until 7 AM. Flooding caused by excessive runoff continues.",
      "Sat 6:58 AM  gone  Flood Warning",
      "Sat 1:50 PM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. The water is expected to fall, but it's still high. Many buildings and roads can be under water. Until Sun 1:08 PM. Never drive or walk through water on a road.",
      "Sun 12:00 AM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. The water is expected to fall, but it's still high. Many buildings and roads can be under water. Until 1:08 PM. Never drive or walk through water on a road.",
      "Sun 1:56 AM  now  Flood Warning | Major flooding now: Swannanoa River at Biltmore. The water is expected to fall, but it's still high. Many buildings and roads can be under water. Until 1 PM. Never drive or walk through water on a road.",
    ]);
  }, 60_000);

  // The bulletin of 5:39 PM says "THIS STORM IS MOVING INTO THE CITY OF JOPLIN". They had no tags then: today it would say "observed", and ring.
  it("Joplin, May 22, 2011: at the hospital", async () => {
    expect(await read("Joplin")).toEqual([
      "Sun 5:18 PM  SOUND  Tornado Warning | Take cover now. Until 6 PM.",
      "Sun 5:30 PM  now  Tornado Warning | Take cover now. Until 6 PM. A TORNADO WARNING REMAINS IN EFFECT UNTIL 600 PM CDT FOR NORTHWESTERN NEWTON...SOUTHWESTERN JASPER AND SOUTHEASTERN CHEROKEE COUNTIES",
      "Sun 5:48 PM  SOUND  Tornado Warning | Take cover now. Until 6:30 PM.",
      "Sun 5:54 PM  SOUND  Flash Flood Warning | Shelter on the lowest floor that stays dry. Until midnight tonight. Tornado Warning also in effect.",
      "Sun 5:54 PM  now  Tornado Warning | Take cover now. Lowest floor that stays dry, away from windows. Until 6 PM. Flash Flood Warning also in effect. A TORNADO WARNING REMAINS IN EFFECT UNTIL 600 PM CDT FOR NORTHWESTERN NEWTON...SOUTHWESTERN JASPER AND SOUTHEASTERN CHEROKEE COUNTIES",
      "Sun 5:54 PM  now  Tornado Warning | Take cover now. Lowest floor that stays dry, away from windows. Until 6:30 PM. Flash Flood Warning also in effect.",
      "Sun 6:00 PM  gone  Tornado Warning",
      "Sun 6:02 PM  now  Tornado Warning | Take cover now. Lowest floor that stays dry, away from windows. Until 6:30 PM. Flash Flood Warning also in effect. A TORNADO WARNING REMAINS IN EFFECT UNTIL 630 PM CDT FOR SOUTHWESTERN LAWRENCE...NORTHERN NEWTON AND SOUTHERN JASPER COUNTIES",
      "Sun 6:20 PM  now  Flash Flood Warning | Move to higher ground now. Until midnight tonight.",
      "Sun 6:22 PM  gone  Tornado Warning",
      "Sun 11:50 PM  gone  Flash Flood Warning",
    ]);
  }, 60_000);

  // The bulletin of 9:05 PM says "Mayfield around 930 PM CST", that of 9:26 PM "observed over Mayfield".
  it("Mayfield, December 10, 2021: in the dark", async () => {
    expect(await read("Mayfield")).toEqual([
      "Fri 9:06 PM  SOUND  Tornado Warning | Take cover now. Tornado around 9:30 PM near Mayfield. Until 9:45 PM. Particularly dangerous situation. Tornado observed. Damaging tornado.",
      "Fri 9:26 PM  SOUND  Tornado Emergency | Take cover now. Until 10:15 PM. Tornado observed. TORNADO EMERGENCY FOR Mayfield",
      "Fri 9:30 PM  now  Tornado Warning | Take cover now. Until 9:45 PM. Particularly dangerous situation. Tornado observed. Damaging tornado.",
      "Fri 9:38 PM  gone  Tornado Emergency",
      "Fri 9:46 PM  gone  Tornado Warning",
    ]);
  }, 60_000);

  // On Friday at 6:25 PM the bulletin first speaks of "life threatening conditions" and "Travel will be impossible".
  it("Buffalo, December 21 to 26, 2022: the blizzard", async () => {
    expect(await read("Buffalo")).toEqual([
      "Wed 1:44 PM  SOUND  Lakeshore Flood Warning | From Fri 7 AM until Sat 7 PM. Significant lakeshore flooding expected.",
      "Thu 3:54 AM  SOUND  Blizzard Warning | From Fri 7 AM until Sun 7 AM. Blizzard conditions expected. Total snow accumulations of 1 to 3 feet. Winds gusting as high as 70 mph Friday and Friday night.",
      "Thu 6:48 PM  now  Blizzard Warning | From Fri 7 AM until Sun 7 AM. Blizzard conditions expected. Total snow accumulations of 2 to 3 feet with locally higher amounts possible.",
      "Fri 12:00 AM  now  Lakeshore Flood Warning | From 7 AM until Sat 7 PM. Significant lakeshore flooding expected.",
      "Fri 12:00 AM  now  Blizzard Warning | From 7 AM until Sun 7 AM. Blizzard conditions expected. Total snow accumulations of 2 to 3 feet with locally higher amounts possible.",
      "Fri 7:00 AM  now  Lakeshore Flood Warning | Until Sat 7 PM. Significant lakeshore flooding expected.",
      "Fri 7:00 AM  now  Blizzard Warning | Stay inside. Don't drive. Until Sun 7 AM. Blizzard conditions expected. Total snow accumulations of 2 to 3 feet with locally higher amounts possible.",
      "Fri 12:20 PM  now  Lakeshore Flood Warning | Until Sat 7 PM. Significant lakeshore flooding.",
      "Fri 6:26 PM  now  Blizzard Warning | Stay inside. Don't drive. Until Sun 7 AM. Travel will be impossible. Blizzard conditions and very heavy lake effect snow will produce life threatening conditions.",
      "Sat 12:00 AM  now  Lakeshore Flood Warning | Until 7 PM. Significant lakeshore flooding.",
      "Sat 1:26 AM  now  Lakeshore Flood Warning | Until 7 PM. Significant lakeshore flooding. Although the highest levels have been reached, lakeshore flooding will continue today.",
      "Sat 6:24 AM  gone  Lakeshore Flood Warning",
      "Sat 9:54 AM  now  Blizzard Warning | Stay inside. Don't drive. Until Sun 7 AM. Travel will be impossible. Life threatening blizzard conditions and heavy lake effect snow.",
      "Sun 12:00 AM  now  Blizzard Warning | Stay inside. Don't drive. Until 7 AM. Travel will be impossible. Life threatening blizzard conditions and heavy lake effect snow.",
      "Sun 2:36 AM  now  Blizzard Warning | Stay inside. Don't drive. Until 7 AM. Blizzard conditions. Additional snow accumulations of 4 to 9 inches. Winds gusting as high as 45 mph.",
      "Sun 5:46 AM  silent  Winter Storm Warning | Until Mon 4 AM. BLIZZARD WARNING IS REPLACED BY A WINTER STORM WARNING WHICH IS IN EFFECT UNTIL 4 AM EST MONDAY",
      "Sun 5:48 AM  gone  Blizzard Warning",
      "Sun 12:44 PM  now  Winter Storm Warning | Until Mon 4 AM. Heavy lake effect snow. Additional snow accumulations of 8 to 16 inches in the most persistent bands.",
      "Sun 3:38 PM  now  Winter Storm Warning | Until Mon 4 AM. Heavy lake effect snow. Additional snow accumulations of 7 to 14 inches.",
      "Mon 12:00 AM  now  Winter Storm Warning | Until 4 AM. Heavy lake effect snow. Additional snow accumulations of 7 to 14 inches.",
      "Mon 12:32 AM  now  Winter Storm Warning | Until 4 AM. Heavy snow. Additional snow accumulations of 2 to 4 inches.",
      "Mon 3:44 AM  gone  Winter Storm Warning",
    ]);
  }, 60_000);

  // The water rose in the bulletins from "5-8 feet above ground" on Monday to "12-18 feet" on Wednesday at 9:19 AM. Until
  // Tuesday night they said "Leave immediately if evacuation orders are given for your area", from Wednesday at 5:27 AM on
  // "Move to upper floors to escape rising water if necessary": from there on nobody is told to leave. It sounds again on
  // Tuesday at 8:06 AM, with more than 9 feet for the first time, and on Wednesday at 7:08 AM, with 6 feet more than then.
  it("Fort Myers Beach, September 26 to 29, 2022: Hurricane Ian", async () => {
    expect(await read("FortMyersBeach")).toEqual([
      "Mon 5:10 PM  SOUND  Storm Surge Warning | Leave now if you are told to. Water 5 to 8 feet above ground possible near the coast. Until further notice.",
      "Mon 5:10 PM  SOUND  Tropical Storm Warning | Until further notice. Winds 40 to 50 mph with gusts to 85 mph.",
      "Mon 11:16 PM  now  Storm Surge Warning | Leave now if you are told to. Water 4 to 7 feet above ground possible near the coast. Until further notice.",
      "Mon 11:16 PM  now  Tropical Storm Warning | Until further notice. Winds 45 to 55 mph with gusts to 85 mph.",
      "Tue 5:08 AM  SOUND  Hurricane Warning | Leave now if you are told to. Until further notice. Winds 45 to 60 mph with gusts to 85 mph.",
      "Tue 5:10 AM  gone  Tropical Storm Warning",
      "Tue 8:06 AM  SOUND  Storm Surge Warning | Leave now if you are told to. Water 7 to 10 feet above ground possible near the coast. Until further notice.",
      "Tue 11:16 AM  now  Storm Surge Warning | Leave now if you are told to. Water 8 to 12 feet above ground possible near the coast. Until further notice.",
      "Tue 11:16 AM  now  Hurricane Warning | Leave now if you are told to. Until further notice. Winds 55 to 75 mph with gusts to 90 mph.",
      "Tue 5:28 PM  now  Hurricane Warning | Leave now if you are told to. Until further notice. Winds 90 to 110 mph with gusts to 135 mph.",
      "Tue 11:18 PM  now  Hurricane Warning | Leave now if you are told to. Until further notice. Winds 100 to 120 mph with gusts to 150 mph.",
      "Wed 5:28 AM  now  Storm Surge Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Water 8 to 12 feet above ground possible near the coast. Until further notice.",
      "Wed 5:28 AM  now  Hurricane Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Until further notice. Winds 90 to 110 mph with gusts to 135 mph.",
      "Wed 7:08 AM  SOUND  Storm Surge Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Water 12 to 16 feet above ground possible near the coast. Until further notice.",
      "Wed 9:20 AM  now  Storm Surge Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Water 12 to 18 feet above ground possible near the coast. Until further notice.",
      "Wed 10:46 AM  SOUND  Extreme Wind Warning | Take cover now. Lowest floor that stays dry, away from windows. Until 12:45 PM. Storm Surge Warning also in effect.",
      "Wed 10:46 AM  now  Storm Surge Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Water 12 to 18 feet above ground possible near the coast. Until further notice. Extreme Wind Warning also in effect.",
      "Wed 10:46 AM  now  Hurricane Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Until further notice. Extreme Wind Warning also in effect. Winds 90 to 110 mph with gusts to 135 mph.",
      "Wed 11:22 AM  now  Hurricane Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Until further notice. Extreme Wind Warning also in effect. Winds 120 to 140 mph with gusts to 175 mph.",
      "Wed 12:46 PM  now  Storm Surge Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Water 12 to 18 feet above ground possible near the coast. Until further notice.",
      "Wed 12:46 PM  now  Hurricane Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Until further notice. Winds 120 to 140 mph with gusts to 175 mph.",
      "Wed 12:46 PM  gone  Extreme Wind Warning",
      "Wed 3:04 PM  SOUND  Extreme Wind Warning | Take cover now. Lowest floor that stays dry, away from windows. Until 6 PM. Storm Surge Warning also in effect.",
      "Wed 3:04 PM  now  Storm Surge Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Water 12 to 18 feet above ground possible near the coast. Until further notice. Extreme Wind Warning also in effect.",
      "Wed 3:04 PM  now  Hurricane Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Until further notice. Extreme Wind Warning also in effect. Winds 120 to 140 mph with gusts to 175 mph.",
      "Wed 5:50 PM  now  Hurricane Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Until further notice. Extreme Wind Warning also in effect. Winds 80 to 100 mph with gusts to 125 mph.",
      "Wed 6:00 PM  now  Storm Surge Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Water 12 to 18 feet above ground possible near the coast. Until further notice.",
      "Wed 6:00 PM  now  Hurricane Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Until further notice. Winds 80 to 100 mph with gusts to 125 mph.",
      "Wed 6:00 PM  gone  Extreme Wind Warning",
      "Wed 11:14 PM  now  Storm Surge Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Water 8 to 10 feet above ground possible near the coast. Until further notice.",
      "Wed 11:14 PM  now  Hurricane Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Until further notice. Winds 35 to 45 mph with gusts to 70 mph.",
      "Thu 2:26 AM  now  Storm Surge Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Water 5 to 8 feet above ground possible near the coast. Until further notice.",
      "Thu 2:26 AM  now  Hurricane Warning | Stay inside, away from windows. If water comes in, go to a higher floor. Until further notice. Winds 30 to 40 mph with gusts to 60 mph.",
      "Thu 5:10 AM  SOUND  Tropical Storm Warning | Until further notice. Winds 25 to 35 mph with gusts to 45 mph.",
      "Thu 5:10 AM  now  Storm Surge Warning | Shelter inside, away from windows and water. Water 4 to 6 feet above ground possible near the coast. Until further notice.",
      "Thu 5:12 AM  gone  Hurricane Warning",
      "Thu 8:26 AM  now  Tropical Storm Warning | Until further notice. Winds 20 to 30 mph with gusts to 45 mph.",
      "Thu 8:28 AM  gone  Storm Surge Warning",
      "Thu 11:32 AM  gone  Tropical Storm Warning",
    ]);
  }, 60_000);
});
