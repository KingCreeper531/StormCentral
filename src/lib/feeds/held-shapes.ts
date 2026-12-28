/**
 * The NWS hazard map with its shapes kept, so that seeing it doesn't mean loading all of them again.
 *
 * NOAA's map service has every US watch, warning and advisory as drawn, but asked for all the shapes at once it takes
 * 14 to 40 seconds. An alert's shape never changes while its id stays (a new polygon comes with a new id), so each is
 * loaded once, and only again should the list say that it ends at another time than the one held: a list without shapes says what's out, and only the shapes not held yet are asked for, the most
 * dangerous first, in a few small requests at a time. The storm-based polygons come from api.weather.gov, which
 * answers in under a second.
 *
 * The service loads its data anew every few minutes, and for up to half a minute then answers that there are no
 * alerts at all. It numbers its rows anew each time too. So an empty list counts as a failure (hazards.ts), shapes are
 * asked for by alert id and never by row number, and an alert is only drawn once all of its zones are here.
 */
import { endsAt } from "../alerting/told";
import type { WeatherAlert } from "../api/types";
import { warmFor } from "./cache";
import { trueNow, trueTime } from "./true-time";

/** An alert that is out and can't be drawn yet. */
export interface Unseen {
  event: string;
  /** "BOX"; empty when it isn't named. */
  office: string;
  atSea?: true;
}

/** An alert on the list: how many shapes (zones) it's drawn with, how dangerous it is, and when it ends. */
export interface ListedAlert {
  id: string;
  zones: number;
  rank: number;
  end: number;
  /** Its kind and the office that sent it, for when its shape is missing. */
  what?: Unseen;
  /** For the kinds `storms` has as well: when it was issued. */
  issued?: number;
}

export interface ShapeSource {
  /** Everything that's out, without shapes. */
  list(): Promise<ListedAlert[]>;
  /** The storm-based warnings with their polygons, and the ids of all alerts of their kinds that may still be drawn (some have no polygon there). */
  storms(): Promise<{ alerts: WeatherAlert[]; out: ReadonlySet<string> }>;
  /** The ids of those that the weather service itself says are cancelled or replaced: the map service goes on listing them until they would have ended. */
  gone?(): Promise<ReadonlySet<string>>;
  /** These alerts (or all of them, in one go) with their shapes, and how many zones came of each. */
  shapes(which: string[] | "all"): Promise<{ alert: WeatherAlert; zones: number }[]>;
}

export interface SourceAlerts {
  alerts: WeatherAlert[];
  /** Alerts that are out but whose shapes aren't here yet; null when it isn't known what's out. */
  missing: string[] | null;
  /** What those are, for whoever must know whether one of them could matter. */
  unseen?: Unseen[];
  /** It may lack some (HazardsResponse). */
  unsure?: true;
  /** When the list is from, if it couldn't be loaded anew for longer than usual. */
  asOf?: number;
}

/** How old the list may get before it's loaded again, and how soon to try again when that failed or shapes are missing. */
const REFRESH_MS = 60_000;
const RETRY_MS = 10_000; // a little longer after each failure, up to REFRESH_MS
/** The list gets about this old in normal running, a failed try included. An older one is refreshed before it's shown again. */
const USUAL_MS = 2.5 * 60_000;
/** How long the last list may stand in while loading it fails, with its age in the answer (`asOf`). */
const KEEP_LIST_MS = 6 * 60_000;
const KEEP_STORMS_MS = 3 * 60_000;
/** What was gone is gone; but an old list, or none, takes nothing off the map. */
const KEEP_GONE_MS = 10 * 60_000;
/** An alert issued this recently may not have reached api.weather.gov's list yet; an older one it doesn't have is over. */
const NEW_MS = 5 * 60_000;
/** New alerts wait this long for their shapes, so the map changes in one go; then it says what's missing. */
const HOLD_MS = 10_000;
/** After this, the shapes still to load wait for a newer list. */
const FILL_MS = 45_000;
/** A free public service: this many requests at a time, each about a second's work for it. */
const PARALLEL = 4;
const BATCH = { alerts: 25, zones: 100 };
/**
 * With more alerts than this to load (at the start) the whole map is asked for in one request as well. When the service
 * is busy a small request can take as long as that one, and then dozens of small ones would take minutes.
 */
const MANY = 400;
/** The server goes on refreshing its copy for this long after someone last asked for it, our own for longer (`warmFor`). The shapes stay for whoever comes next. */
const WANTED_MS = 10 * 60_000;

function batches(rows: ListedAlert[]): string[][] {
  const out: string[][] = [];
  let zones = Infinity;
  for (const r of rows) {
    if (zones + r.zones > BATCH.zones || out.at(-1)!.length >= BATCH.alerts) {
      out.push([]);
      zones = 0;
    }
    out.at(-1)!.push(r.id);
    zones += r.zones;
  }
  return out;
}

/** Whether two lists have the same in them, in any order: the map service numbers its rows anew every few minutes. */
function sameOnes(a: readonly unknown[] | null, b: readonly unknown[] | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  const there = new Set(b);
  return new Set(a).size === there.size && a.every((x) => there.has(x));
}

/** When an alert ends, read as the list reads it (hazards.ts). */
const endOf = (a: WeatherAlert) => endsAt(a) || Infinity;

/**
 * `ahead`: the server's way. It refreshes its copy by itself and answers from it at once. Otherwise (a phone or a
 * browser, which asks again only minutes later) an answer waits for the refresh, and what's out is only known when that
 * worked: the screen keeps its own last answer, which may be newer than the one here.
 */
export function heldShapes(source: ShapeSource, { ahead }: { ahead: boolean }) {
  /** Every alert held, with its shape. */
  const shapes = new Map<string, WeatherAlert>();
  /** When each of them ends, as the list had it when its shape was loaded. */
  const ends = new Map<string, number>();
  /** The storm-based ones api.weather.gov has now, which may not be on the list yet. */
  let storms: WeatherAlert[] = [];
  let stormIds: ReadonlySet<string> = new Set();
  let stormsAt = -Infinity;
  let gone: ReadonlySet<string> = new Set();
  let goneAt = -Infinity;
  let listed: ListedAlert[] = [];
  let listedAt = -Infinity;
  let last: SourceAlerts = { alerts: [], missing: null };

  let refreshing: Promise<void> | null = null;
  /** When the last refresh began. What it loads counts as from then. */
  let startedAt = 0;
  let whole = false;
  let due = 0;
  let retry = RETRY_MS;
  let wantedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const hold = (a: WeatherAlert, end = endOf(a)) => {
    shapes.set(a.id, a);
    ends.set(a.id, end);
  };

  const recent = (at: number, keep: number) => (ahead ? Date.now() - at < keep : at >= startedAt);

  /**
   * Whether an alert on the list is over: cancelled, or replaced by one with a new polygon. api.weather.gov drops it at
   * once, the map service only minutes later. (No alerts of these kinds at all is a bad answer sooner than a quiet day.)
   */
  const over = (r: ListedAlert) => (gone.has(r.id) && recent(goneAt, KEEP_GONE_MS)) || (r.issued !== undefined && r.issued < trueTime(stormsAt) - NEW_MS && stormIds.size > 0 && !stormIds.has(r.id));

  /** What's held now; the very same object until something changes (the route then has nothing new to send). */
  function answer(): SourceAlerts {
    const now = trueNow();
    const out = new Map<string, WeatherAlert>();
    for (const a of recent(stormsAt, KEEP_STORMS_MS) ? storms : []) if (endsAt(a) > now) out.set(a.id, a);
    const known = recent(listedAt, KEEP_LIST_MS);
    const missing: string[] = [];
    const unseen: Unseen[] = [];
    for (const r of known ? listed : []) {
      if (r.end <= now || over(r)) continue;
      const a = shapes.get(r.id);
      if (a) out.set(r.id, a);
      else {
        missing.push(r.id);
        if (r.what) unseen.push(r.what);
      }
    }
    const next: SourceAlerts = { alerts: [...out.values()], missing: known ? missing : null, ...(known && unseen.length > 0 && { unseen }), ...(known && Date.now() - listedAt > USUAL_MS && { asOf: trueTime(listedAt) }) };
    if (next.asOf !== last.asOf || !sameOnes(next.alerts, last.alerts) || !sameOnes(next.missing, last.missing)) last = next;
    return last;
  }

  async function fill(rows: ListedAlert[], stopAt: number) {
    const wanted = new Map(rows.map((r) => [r.id, r]));
    const queue: ("all" | string[])[] = batches(rows);
    if (rows.length > MANY) queue.unshift("all");
    let empty = 0;
    const work = async () => {
      while (queue.length && Date.now() < stopAt) {
        const which = queue.shift()!;
        const got = await source.shapes(which).catch(() => null); // asked for again at the next refresh
        for (const g of got ?? []) {
          const r = wanted.get(g.alert.id);
          if (r && g.zones >= r.zones) hold(g.alert, r.end);
        }
        // That was everything, or nothing at all again and again: the service is loading its data anew.
        if (got && (got.length ? which === "all" : ++empty >= PARALLEL)) queue.length = 0;
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, work));
  }

  async function refresh() {
    const at = (startedAt = Date.now());
    const listing = source.list();
    listing.catch(() => {}); // it's waited for below
    const ended = source.gone?.().then(
      (ids) => {
        gone = ids;
        goneAt = at;
      },
      () => {}, // The last ones count for a while.
    );
    try {
      const got = await source.storms();
      const before = new Map(storms.map((a) => [a.id, a]));
      storms = got.alerts.map((a) => {
        const b = before.get(a.id);
        return b && endOf(b) === endOf(a) ? b : a;
      });
      stormIds = got.out;
      stormsAt = at;
      for (const a of storms) hold(a);
    } catch {
      // The last ones stand in for a little while. The list has them too.
    }
    const rows = await listing;
    await ended;
    const show = () => {
      listed = rows;
      listedAt = at;
    };
    // A whole map stays as it is until the new alerts' shapes are here too; one with holes, or an old one, changes at once.
    const held = answer();
    const waited = setTimeout(show, held.missing?.length === 0 && !held.asOf ? HOLD_MS : 0);
    const stopAt = Date.now() + FILL_MS;
    const load = (which: (r: ListedAlert) => boolean) => fill(rows.filter((r) => which(r) && !over(r)).sort((a, b) => b.rank - a.rank), stopAt);
    await load((r) => !shapes.has(r.id));
    clearTimeout(waited);
    show();
    // Those held with another end than the list has now: shown as they are until they're here anew. api.weather.gov's are as new as can be.
    const current = new Set(stormsAt === at ? storms.map((a) => a.id) : []);
    await load((r) => shapes.has(r.id) && ends.get(r.id) !== r.end && !current.has(r.id));
    const out = new Set([...rows, ...storms].map((r) => r.id));
    for (const id of shapes.keys()) {
      if (out.has(id)) continue;
      shapes.delete(id);
      ends.delete(id);
    }
  }

  function start() {
    clearTimeout(timer);
    refreshing ??= refresh()
      .then(
        () => answer().missing?.length === 0,
        () => false,
      )
      .then((all) => {
        whole = all;
        refreshing = null;
        due = Date.now() + (whole ? REFRESH_MS : retry);
        retry = whole ? RETRY_MS : Math.min(REFRESH_MS, retry * 1.5);
        if (!ahead || Date.now() - wantedAt > Math.max(WANTED_MS, warmFor())) return;
        timer = setTimeout(start, due - Date.now());
        (timer as { unref?: () => void }).unref?.(); // never what keeps the process alive
      });
  }

  /**
   * Shapes a server had before it was started anew, so they needn't be loaded again. They only count as shapes: whether
   * an alert is out is for the list to say, and those it doesn't name are dropped with it.
   */
  const restore = (alerts: readonly WeatherAlert[]) => {
    for (const a of alerts) if (!shapes.has(a.id)) hold(a);
  };

  /** What's out, with what's missing of it. Never fails, and takes 3 seconds at most when there's nothing (current) to show. */
  async function load(): Promise<SourceAlerts> {
    wantedAt = Date.now();
    if (wantedAt >= due) start();
    const { missing, asOf } = answer();
    const wait = ahead ? (missing && !asOf ? 0 : 3_000) : whole ? 20_000 : 3_000;
    if (refreshing && wait) {
      let enough: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([refreshing, new Promise((r) => (enough = setTimeout(r, wait)))]);
      clearTimeout(enough);
    }
    return answer();
  }
  return Object.assign(load, { restore });
}
