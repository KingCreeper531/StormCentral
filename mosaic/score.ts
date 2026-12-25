import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { groundRange, polarOf } from "@/lib/pro/nexrad/sweep-read";
import { destination } from "@/lib/geo";
import { loadedScan, movedKm, readScan, type LoadedScan } from "@/lib/radar/joined-view";
import { SCORED_FROM, type Counts, type ScoreFile, type ScoreRow, type Tally } from "@/lib/radar/own-map-scores";
import type { Site } from "./area";
import type { Ticks } from "./bucket";
import { cellAt, HEIGHT, levelOf, mapAt, placeOf, WIDTH, type Grid } from "./noaa";
import { stationsAt, type Station } from "./stations";
import type { Store } from "./store";

/**
 * The map scores itself against the stations and NOAA's two maps, once an hour, at a minute drawn by chance. It looks
 * back an hour and a half: the stations' reports have to be in, and our own pieces still have to be there. What it
 * finds goes into scores.json beside the map, and the page /radar-scores shows it.
 */
export const SCORES_FILE = "scores.json";
const HOUR_MS = 3_600_000;
const BACK_MS = 88 * 60_000;
/** Rain a beam sees takes this long to the ground and into the sensor. The same for every map. */
const FALL_MS = 10 * 60_000;
const KEEP_MS = 60 * 24 * HOUR_MS;
const RETRY_MS = 10 * 60_000;
const NEAR_KM = 40;
const WEST = -105;
/** A storm, what counts as one nearby, and what counts as nothing like it, dBZ; and how far to look, cells of about a km. */
const STORM = levelOf(45);
const STORM_TOO = levelOf(40);
const NO_STORM = levelOf(20);
const LOOK = 3;
/**
 * Ours shows storms where they are now, NOAA's maps where they were 3 to 5 minutes ago: a fast one is 10 km further on.
 * So it only counts as false when they have nothing strong this far around either, and a missing one is looked for further.
 */
const FAR = 12;
const LOOK_FOR = 6;

const tally = (): Tally => ({ wet: 0, dry: 0, seen: [[0, 0], [0, 0], [0, 0]], false: [[0, 0], [0, 0], [0, 0]] });
const FROM = SCORED_FROM.map(levelOf);

/** One station more in a tally. `levels`: what ours and NOAA's two maps show there. */
function add(t: Tally, wet: boolean, levels: readonly number[]) {
  t[wet ? "wet" : "dry"]++;
  const counts: Counts = wet ? t.seen : t.false;
  levels.forEach((level, m) => FROM.forEach((from, i) => level >= from && counts[m]![i]!++));
}

/** The strongest within so many cells. */
function strongest(g: Grid, cell: number, look: number): number {
  const y0 = Math.floor(cell / WIDTH);
  const x0 = cell % WIDTH;
  let most = 0;
  for (let y = Math.max(0, y0 - look); y <= Math.min(HEIGHT - 1, y0 + look); y++) {
    for (let x = Math.max(0, x0 - look); x <= Math.min(WIDTH - 1, x0 + look); x++) most = Math.max(most, g[y * WIDTH + x]!);
  }
  return most;
}
const km2Of = (cell: number) => 1.112 * 1.112 * Math.cos((placeOf(cell).lat * Math.PI) / 180);

/** Compares one moment. `scans` gives ours radar by radar, so that they are never all in memory. */
export async function compare(time: number, scans: AsyncIterable<LoadedScan>, base: Grid, lowest: Grid, stations: readonly Station[]): Promise<Omit<ScoreRow, "server">> {
  const ours = stations.map(() => ({ inside: -Infinity, level: -1 }));
  /** Where ours has a storm, one bit a cell. */
  const storm = new Uint8Array(Math.ceil((WIDTH * HEIGHT) / 8));
  const strange = new Map<number, number>();
  const cores: number[] = [];
  for (let i = 0; i < base.length; i++) if (base[i]! >= STORM && lowest[i]! >= STORM) cores.push(i);
  const shown = new Map<number, number>();
  const ages: number[] = [];
  for await (const s of scans) {
    ages.push((time - s.time) / 60_000);
    const near = (p: { lat: number; lon: number }) => Math.abs(p.lat - s.site.lat) < 2.2 && Math.abs(p.lon - s.site.lon) < 3.2;
    stations.forEach((p, i) => {
      if (!near(p)) return;
      const one = readScan(s, time, p);
      if (one && one.inside > ours[i]!.inside) ours[i] = { inside: one.inside, level: one.reading.dbz === null ? 0 : levelOf(one.reading.dbz) };
    });
    for (const c of cores) {
      const p = placeOf(c);
      if (!near(p)) continue;
      const one = readScan(s, time, p);
      if (one && one.inside > (shown.get(c) ?? -Infinity)) shown.set(c, one.inside);
    }
    const { piece, border } = s;
    const moved = movedKm(piece, time);
    for (let r = 0; r < piece.nRadials; r++) {
      const az = piece.azimuths[r]! / 10 + 180 / piece.nRadials;
      for (let g = 0; g < piece.ends[r]!; g++) {
        const level = piece.data[r * piece.nGates + g]!;
        if (level < STORM_TOO) continue;
        const km = groundRange(piece.firstGateKm + g * piece.gateKm, piece.elevation);
        const x = km * Math.sin((az * Math.PI) / 180) + moved.east;
        const y = km * Math.cos((az * Math.PI) / 180) + moved.north;
        const place = destination(s.site, ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360, Math.hypot(x, y));
        const cell = cellAt(place.lat, place.lon);
        const here = polarOf(s.site, place.lat, place.lon);
        if (cell < 0 || here.km > border.km[Math.floor((((here.az - piece.azimuths[0]! / 10 + 360) % 360) * piece.nRadials) / 360) % piece.nRadials]!) continue;
        storm[cell >> 3]! |= 1 << (cell & 7);
        if (level < STORM || strange.has(cell) || Math.max(base[cell]!, lowest[cell]!) >= NO_STORM) continue;
        const most = (look: number) => Math.max(strongest(base, cell, look), strongest(lowest, cell, look));
        if (most(LOOK) < NO_STORM && most(FAR) < STORM_TOO) strange.set(cell, level);
      }
    }
  }

  const out = { all: tally(), west: tally(), snow: tally(), near: tally() };
  const wet = stations.filter((s) => s.fell !== "nothing");
  stations.forEach((s, i) => {
    const cell = cellAt(s.lat, s.lon);
    if (cell < 0) return;
    // Where ours says nothing the app shows NOAA's base map.
    const levels = [ours[i]!.level < 0 ? base[cell]! : ours[i]!.level, base[cell]!, lowest[cell]!];
    const rains = s.fell !== "nothing";
    add(out.all, rains, levels);
    if (s.lon < WEST) add(out.west, rains, levels);
    if (s.fell === "snow") add(out.snow, true, levels);
    if (!rains && wet.some((w) => Math.abs(w.lat - s.lat) < 0.4 && polarOf(w, s.lat, s.lon).km <= NEAR_KM)) add(out.near, false, levels);
  });
  let both = 0;
  let missing = 0;
  for (const c of cores) {
    // Past our radars' reach NOAA's map shows, and it has the storm.
    if (!shown.has(c)) continue;
    const km2 = km2Of(c);
    both += km2;
    let found = false;
    const [y0, x0] = [Math.floor(c / WIDTH), c % WIDTH];
    for (let y = Math.max(0, y0 - LOOK_FOR); y <= Math.min(HEIGHT - 1, y0 + LOOK_FOR) && !found; y++) {
      for (let x = Math.max(0, x0 - LOOK_FOR); x <= Math.min(WIDTH - 1, x0 + LOOK_FOR) && !found; x++) found = (storm[(y * WIDTH + x) >> 3]! & (1 << ((y * WIDTH + x) & 7))) > 0;
    }
    if (!found) missing += km2;
  }
  const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
  const worst = [...strange]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([c, level]) => [round(placeOf(c).lat, 2), round(placeOf(c).lon, 2), level / 2 - 33] as [number, number, number]);
  return {
    time,
    ...out,
    strange: { km2: round([...strange.keys()].reduce((n, c) => n + km2Of(c), 0)), worst },
    storms: { km2: Math.round(both), missing: Math.round(missing) },
    age: round(ages.sort((a, b) => a - b)[ages.length >> 1] ?? 0),
  };
}

export interface Facts {
  scans: number;
}

/** Scores the map for as long as the process runs. `facts`: scans made since the start. */
export class Scores {
  private stopped = false;
  private before = { at: 0, scans: 0, cpu: process.cpuUsage() };
  private memory = 0;

  constructor(
    private readonly dir: string,
    private readonly sites: readonly Site[],
    private readonly store: Store,
    private readonly ticks: Ticks,
    private readonly now: () => number,
    private readonly facts: () => Facts,
    private readonly log: (line: string) => void = console.log,
  ) {
    this.before.at = ticks();
  }

  stop() {
    this.stopped = true;
  }

  /** Looks at the memory every few seconds: the most counts. */
  watchMemory() {
    this.memory = Math.max(this.memory, process.memoryUsage.rss());
  }

  async run(sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms).unref())) {
    // The first one once there are pieces from that long ago.
    let next = this.ticks() + BACK_MS + HOUR_MS / 2;
    const timer = setInterval(() => this.watchMemory(), 5_000).unref();
    while (!this.stopped) {
      await sleep(Math.max(1_000, Math.min(60_000, next - this.ticks())));
      if (this.stopped || this.ticks() < next) continue;
      try {
        await this.one();
        next += HOUR_MS * (0.5 + Math.random());
        next = Math.max(next, this.ticks() + HOUR_MS / 4);
      } catch (e) {
        this.log(`The map couldn't be scored (${e instanceof Error ? e.message : String(e)}). Trying again later.`);
        next = this.ticks() + RETRY_MS;
      }
    }
    clearInterval(timer);
  }

  /** Scores one moment and writes it down. */
  async one(back = BACK_MS) {
    const time = this.now() - back;
    const stations = await stationsAt(time + FALL_MS);
    if (stations.length < 500) throw new Error(`only ${stations.length} stations`);
    // One after the other: each is 25 MB.
    const base = await mapAt("base", time);
    const lowest = await mapAt("lowest", time);
    if (!base || !lowest) throw new Error("NOAA's maps aren't there");
    const row = await compare(time, this.scans(time), base, lowest, stations);
    const t = this.ticks();
    const cpu = process.cpuUsage(this.before.cpu);
    const min = (t - this.before.at) / 60_000;
    const { scans } = this.facts();
    const server = {
      scans: Math.round((scans - this.before.scans) / min),
      cpu: Math.round((cpu.user + cpu.system) / 600 / min / 100) / 10,
      memory: Math.round(this.memory / 1e6),
      up: Math.round(process.uptime() / 60),
    };
    this.before = { at: t, scans, cpu: process.cpuUsage() };
    this.memory = 0;
    await this.write({ ...row, server });
  }

  private async *scans(time: number): AsyncGenerator<LoadedScan> {
    for (const site of this.sites) {
      const piece = await this.store.drawnAt(site.id, time, this.now() - time);
      if (piece) yield loadedScan({ site: { id: site.id, lat: site.lat, lon: site.lon, heightKm: site.heightM / 1000, maxAge: this.store.maxAge(site.id) }, time: piece.time, area: piece.area, key: site.id }, piece);
    }
  }

  private async write(row: ScoreRow) {
    const file = path.join(this.dir, SCORES_FILE);
    const old = await readFile(file, "utf8")
      .then((t) => (JSON.parse(t) as ScoreFile).rows)
      .catch(() => []);
    const rows = [...(Array.isArray(old) ? old : []).filter((r) => r.time > row.time - KEEP_MS), row];
    await writeFile(`${file}.new`, JSON.stringify({ rows } satisfies ScoreFile));
    await rename(`${file}.new`, file);
  }
}
