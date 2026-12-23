/**
 * The NWS hazard map with its shapes kept, so that seeing it doesn't mean loading all of them again.
 *
 * NOAA's map service has every US watch, warning and advisory as drawn, but asked for all the shapes at once it takes
 * 14 to 40 seconds. An alert's shape never changes while its id stays (a new polygon comes with a new id), so each is
 * loaded once: a list without shapes says what's out, and only the shapes not held yet are asked for, the most
 * dangerous first, in a few small requests at a time. The storm-based polygons come from api.weather.gov, which
 * answers in under a second.
 *
 * The service loads its data anew every few minutes, and for up to half a minute then answers that there are no
 * alerts at all. It numbers its rows anew each time too. So an empty list counts as a failure (hazards.ts), shapes are
 * asked for by alert id and never by row number, and an alert is only drawn once all of its zones are here.
 */
import type { WeatherAlert } from "../api/types";

/** An alert on the list: how many shapes (zones) it's drawn with, how dangerous it is, and when it ends. */
export interface ListedAlert {
  id: string;
  zones: number;
  rank: number;
  end: number;
}

export interface ShapeSource {
  /** Everything that's out, without shapes. */
  list(): Promise<ListedAlert[]>;
  /** The storm-based warnings, with their polygons. */
  storms(): Promise<WeatherAlert[]>;
  /** These alerts (or all of them, in one go) with their shapes, and how many zones came of each. */
  shapes(which: string[] | "all"): Promise<{ alert: WeatherAlert; zones: number }[]>;
}

export interface SourceAlerts {
  alerts: WeatherAlert[];
  /** Alerts that are out but whose shapes aren't here yet; null when it isn't known what's out. */
  missing: string[] | null;
}

/** How old the list may get before it's loaded again, and how soon to try again when that failed or shapes are missing. */
const REFRESH_MS = 60_000;
const RETRY_MS = 10_000; // a little longer after each failure, up to REFRESH_MS
/** How long the last list may stand in while loading it fails. */
const KEEP_LIST_MS = 6 * 60_000;
const KEEP_STORMS_MS = 3 * 60_000;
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
/** The server goes on refreshing its copy for this long after someone last asked for it. */
const WANTED_MS = 60 * 60_000;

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

const sameList = (a: readonly unknown[] | null, b: readonly unknown[] | null) => a === b || (!!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]));

/**
 * `ahead`: the server's way. It refreshes its copy by itself and answers from it at once. Otherwise (a phone or a
 * browser, which asks again only minutes later) an answer waits for the refresh.
 */
export function heldShapes(source: ShapeSource, { ahead }: { ahead: boolean }) {
  /** Every alert held, with its shape. */
  const shapes = new Map<string, WeatherAlert>();
  /** The storm-based ones api.weather.gov has now, which may not be on the list yet. */
  let storms: WeatherAlert[] = [];
  let stormsAt = -Infinity;
  let listed: ListedAlert[] = [];
  let listedAt = -Infinity;
  let last: SourceAlerts = { alerts: [], missing: null };

  let refreshing: Promise<void> | null = null;
  let due = 0;
  let retry = RETRY_MS;
  let wantedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** What's held now; the very same object until something changes (the route then has nothing new to send). */
  function answer(): SourceAlerts {
    const now = Date.now();
    const out = new Map<string, WeatherAlert>();
    for (const a of now - stormsAt < KEEP_STORMS_MS ? storms : []) if (Date.parse(a.ends ?? a.expires) > now) out.set(a.id, a);
    const known = now - listedAt < KEEP_LIST_MS;
    const missing: string[] = [];
    for (const r of known ? listed : []) {
      if (r.end <= now) continue;
      const a = shapes.get(r.id);
      if (a) out.set(r.id, a);
      else missing.push(r.id);
    }
    const next: SourceAlerts = { alerts: [...out.values()], missing: known ? missing : null };
    if (!sameList(next.alerts, last.alerts) || !sameList(next.missing, last.missing)) last = next;
    return last;
  }

  async function fill(rows: ListedAlert[]) {
    const zones = new Map(rows.map((r) => [r.id, r.zones]));
    const queue: ("all" | string[])[] = batches(rows);
    if (rows.length > MANY) queue.unshift("all");
    const stopAt = Date.now() + FILL_MS;
    let empty = 0;
    const work = async () => {
      while (queue.length && Date.now() < stopAt) {
        const which = queue.shift()!;
        const got = await source.shapes(which).catch(() => null); // asked for again at the next refresh
        for (const g of got ?? []) if (g.zones >= (zones.get(g.alert.id) ?? Infinity)) shapes.set(g.alert.id, g.alert);
        // That was everything, or nothing at all again and again: the service is loading its data anew.
        if (got && (got.length ? which === "all" : ++empty >= PARALLEL)) queue.length = 0;
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, work));
  }

  async function refresh() {
    const listing = source.list().then((rows) => ({ rows, at: Date.now() }));
    listing.catch(() => {}); // it's waited for below
    try {
      const before = new Map(storms.map((a) => [a.id, a]));
      storms = (await source.storms()).map((a) => before.get(a.id) ?? a);
      stormsAt = Date.now();
      for (const a of storms) shapes.set(a.id, a);
    } catch {
      // The last ones stand in for a little while. The list has them too.
    }
    const { rows, at } = await listing;
    const show = () => {
      listed = rows;
      listedAt = at;
    };
    // A whole map stays as it is until the new alerts' shapes are here too; one with holes is filled as they come.
    const hold = setTimeout(show, answer().missing?.length === 0 ? HOLD_MS : 0);
    await fill(rows.filter((r) => !shapes.has(r.id)).sort((a, b) => b.rank - a.rank));
    clearTimeout(hold);
    show();
    const out = new Set([...rows, ...storms].map((r) => r.id));
    for (const id of shapes.keys()) if (!out.has(id)) shapes.delete(id);
  }

  function start() {
    clearTimeout(timer);
    refreshing ??= refresh()
      .then(
        () => answer().missing?.length === 0,
        () => false,
      )
      .then((whole) => {
        refreshing = null;
        due = Date.now() + (whole ? REFRESH_MS : retry);
        retry = whole ? RETRY_MS : Math.min(REFRESH_MS, retry * 1.5);
        if (!ahead || Date.now() - wantedAt > WANTED_MS) return;
        timer = setTimeout(start, due - Date.now());
        (timer as { unref?: () => void }).unref?.(); // never what keeps the process alive
      });
  }

  /** What's out, with what's missing of it. Never fails, and takes 3 seconds at most when there's nothing to show yet. */
  return async function load(): Promise<SourceAlerts> {
    wantedAt = Date.now();
    if (wantedAt >= due) start();
    const { missing } = answer();
    const wait = ahead && missing ? 0 : missing?.length === 0 ? 20_000 : 3_000;
    if (refreshing && wait) {
      let enough: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([refreshing, new Promise((r) => (enough = setTimeout(r, wait)))]);
      clearTimeout(enough);
    }
    return answer();
  };
}
