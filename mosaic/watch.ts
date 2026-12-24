import { parseLevel3, type Level3Product } from "@/lib/pro/nexrad/level3";
import { maxAge, PIECE_MAX_AGE_MS } from "@/lib/radar/joined";
import { areaNumber, canMeet, ownArea, type Site } from "./area";
import { keyOf, type Bucket, type File, type Ticks } from "./bucket";
import { clean, movedTops } from "./clean";
import { sees } from "./hidden";
import { isSick } from "@/lib/radar/sick-radar";
import { agreed, motion, type Motion } from "./motion";
import { cut, cutJudged, gatesWithin, pack } from "./pack";
import { withoutFarms } from "./farms";
import { withoutShine } from "./melting";
import type { Forecast } from "./forecast";
import { judge, type Model } from "./rain";
import { evenOut } from "./smooth";
import { NotWritten, type Store } from "./store";
import { BEAMS, tableOf } from "./tables";

/**
 * How old a radar's scan gets before the next is on the map: its longest usual gap, plus how long its files take, plus
 * this for its classes and a late one. In clear weather Springfield, Missouri takes 12.8 and 4 minutes.
 */
const LATE_MS = 3 * 60_000;
/** A gap longer than this was the radar's trouble, not its rhythm. */
const LONGEST_STEP_MS = 16 * 60_000;
/** Nothing new for this much longer: the radar is off, and its neighbours take over its area. */
const OFF_AFTER_MS = 3 * 60_000;
/** With more than this share of all radars off at once it's the bucket that gets nothing: nobody takes over from anybody. */
const MOST_OFF = 0.25;
/** The classes come 15 to 45 seconds after the scan. Without them a scan goes out after this long, and again when they come. */
const CLASSES_MS = 60_000;
const CLASSES_LATEST_MS = 5 * 60_000;
/** Tops are as old as the volume before, 10 minutes at most. */
const TOPS_MAX_AGE_MS = 20 * 60_000;
/** The higher beams are as old as the volume before, too. They change little in that time, so they're asked for this often at most. */
const BEAMS_MAX_AGE_MS = 20 * 60_000;
const BEAMS_AGAIN_MS = 3 * 60_000;
/** What each of a radar's files is, by its name in the bucket. */
const CODES = { N0B: 153, N0H: 165, N0C: 161, EET: 135, NAB: 153, N1B: 153, N1H: 165, NBB: 153, N2B: 153, N3B: 153 } as const;
type Extra = Exclude<keyof typeof CODES, "N0B" | "N0H" | "EET">;
/** How storms move is told from a scan and one this much older: any closer, and a step of the grid is too much speed. */
const MOTION_FROM_MS = 12 * 60_000;
const MOTION_TO_MS = 4 * 60_000;
/** And it's checked against this many neighbours, if theirs isn't too old. */
const NEIGHBOURS = 4;
const MOTION_MAX_AGE_MS = 30 * 60_000;
/** Questions at the same time, and with a bucket that doesn't answer. */
const ROOM = 6;
/** This many failures in a row: it doesn't answer. */
const DOWN_AFTER = 12;
const RETRY_MS = 10_000;
/** The list is written this often at most, and at least this often while the bucket answers. */
const SAVE_MS = 3_000;
const SAVE_LATEST_MS = 30_000;
const TIDY_MS = 60_000;
/** When nothing can be written it's tried again after this long, and said this often. */
const REWRITE_MS = 30_000;
const RESAY_MS = 60 * 60_000;
const REPORT_MS = 10 * 60_000;

interface Waiting {
  time: number;
  /** When the scan's file was put in the bucket. */
  put: number;
  file: Uint8Array;
  since: number;
  askAt: number;
  /** It went out without classes already. */
  sent: boolean;
}

interface Radar {
  site: Site;
  /** Its own area among the radars that work, and the area's number. */
  area: Float32Array | null;
  number: number;
  /** Start of the newest scan seen. */
  last: number;
  /** null until the bucket has answered for it once. */
  off: boolean | null;
  /** How old its scans may get. */
  maxAge: number;
  /** The last few times between scans, and between a scan's start and its file. */
  steps: number[];
  lags: number[];
  /** How long its classes came after the scan, the last few times. */
  behind: number[];
  askAt: number;
  misses: number;
  fresh: { file: File; tries: number }[];
  waiting: Waiting[];
  /** `put`: when they were finished. */
  tops: { time: number; put: number; file: Uint8Array } | null;
  /** Whether it has a table of what's around it (tables.ts), and whether mountains hide some of its lowest beam. */
  table: boolean;
  mountains: boolean;
  /** Its newest higher beams and what goes with them, as they are in the bucket. */
  extra: Partial<Record<Extra, { time: number; file: Uint8Array }>>;
  extraAt: number;
  /** Of the last rounds, by their start: whether the radar showed the ground (`true`), or nobody can tell (`null`). */
  sick: Map<number, boolean | null>;
  /** How its storms moved by its newest scan that could tell. */
  motion: (Motion & { time: number }) | null;
  /** The nearest first. */
  neighbours: Radar[];
  /** How far mountains let it see. */
  sees: Uint8Array | null;
  /** Its newest scan has to be cut again. */
  redo: boolean;
  busy: boolean;
  holdUntil: number;
}

export interface WatchOptions {
  sites: readonly Site[];
  bucket: Bucket;
  store: Store;
  /** What the new cleaning needs (rain.ts). Without it, or without a radar's table, the rules of clean.ts do it. */
  rain?: { model: Model; tables: string; version: number; forecast: Forecast | null };
  ticks?: Ticks;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
}

/** The longest of the last few, but not the one time it took longer than all others. */
const usual = (v: number[]) => [...v].sort((a, b) => b - a)[Math.min(1, v.length - 1)] ?? 0;
const middle = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;
const message = (e: unknown) => (e instanceof Error ? ((e.cause as Error | undefined)?.message ?? e.message) : String(e));

/**
 * Watches the bucket for every radar's next lowest scan, and turns each into a piece of the map as soon as it's there.
 * Everything is timed by a clock that only goes forward and by the bucket's time of day, never by this computer's.
 */
export class Watch {
  private readonly radars: Radar[];
  private readonly ticks: Ticks;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly log: (line: string) => void;
  private readonly bucket: Bucket;
  private readonly store: Store;
  private readonly rain: WatchOptions["rain"];
  private running = 0;
  private failures = 0;
  private down = false;
  /** The radars the areas are for. null: not worked out yet, and no piece goes out. */
  private working: Set<string> | null = null;
  private sourceDown = false;
  /** Tops that can't be read, by name. */
  private readonly broken = new Set<string>();
  /** Nothing could be written: there's no room, and until `fullUntil` nothing is tried (-Infinity: it works). */
  private full = false;
  private fullUntil = -Infinity;
  private saidFullAt = -Infinity;
  private saveAt = -Infinity;
  private savedTime = 0;
  private tidiedAt = -Infinity;
  private wake = () => {};
  private stopped = false;
  /** Scans made since the start. */
  scans = 0;
  /** Since the last report. */
  private done = { scans: 0, without: 0, unforeseen: 0, again: 0, broken: 0, late: [] as number[] };

  constructor({ sites, bucket, store, rain, ticks = () => performance.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log }: WatchOptions) {
    this.ticks = ticks;
    this.sleep = sleep;
    this.log = log;
    this.bucket = bucket;
    this.store = store;
    this.rain = rain;
    this.radars = sites.map((site) => ({
      site,
      area: null,
      number: 0,
      last: store.newest(site.id)?.time ?? 0,
      off: null,
      maxAge: PIECE_MAX_AGE_MS,
      steps: [],
      lags: [],
      behind: [],
      askAt: 0,
      misses: 0,
      fresh: [],
      waiting: [],
      tops: null,
      table: false,
      mountains: false,
      extra: {},
      extraAt: -Infinity,
      sick: new Map(),
      motion: null,
      neighbours: [],
      sees: sees(site.id),
      redo: false,
      busy: false,
      holdUntil: 0,
    }));
    const km = (a: Site, b: Site) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180));
    for (const r of this.radars) r.neighbours = this.radars.filter((o) => canMeet(o.site, r.site)).sort((a, b) => km(a.site, r.site) - km(b.site, r.site));
  }

  stop() {
    this.stopped = true;
    this.wake();
  }

  async run() {
    // The bucket's time of day comes first: what to ask for depends on it.
    for (let tries = 0; !this.bucket.heard && !this.stopped; tries++) {
      try {
        await this.bucket.list(this.radars[0]!.site.id, "N0B", this.bucket.now());
      } catch (e) {
        if (!tries) this.log(`The bucket doesn't answer (${message(e)}). Trying until it does.`);
        await this.sleep(RETRY_MS);
      }
    }
    if (this.rain) {
      for (const r of this.radars) {
        const table = await tableOf(this.rain.tables, r.site.id);
        r.table = table != null;
        this.store.mountains(r.site.id, r.table);
        r.mountains = table?.hidden.some((v) => (v & 1) > 0) ?? false;
      }
    }
    const began = this.ticks();
    let reportAt = began + REPORT_MS;
    let used = { at: began, asked: 0, bytes: 0, cpu: process.cpuUsage() };
    while (!this.stopped) {
      const t = this.ticks();
      const room = this.down ? 1 : ROOM;
      if (this.running < room) {
        const due = this.radars.filter((r) => !r.busy && this.dueAt(r) <= t).sort((a, b) => this.dueAt(a) - this.dueAt(b));
        for (const r of due.slice(0, room - this.running)) void this.turn(r);
      }
      await this.upkeep(t - began);
      if (t >= reportAt) {
        reportAt = t + REPORT_MS;
        used = this.report(used);
      }
      await Promise.race([this.sleep(this.down ? 1_000 : 250), new Promise<void>((r) => (this.wake = r))]);
    }
    while (this.running) await this.sleep(50);
  }

  /** When there's something to do for a radar. */
  private dueAt(r: Radar): number {
    let at = r.askAt;
    if (this.working) {
      if (r.fresh.length || r.redo) at = 0;
      for (const w of r.waiting) at = Math.min(at, w.askAt);
    }
    return Math.max(at, r.holdUntil);
  }

  private async turn(r: Radar) {
    r.busy = true;
    this.running++;
    try {
      if (r.askAt <= this.ticks()) await this.look(r);
      if (this.working) {
        await this.fetch(r);
        for (const w of [...r.waiting]) if (w.askAt <= this.ticks()) await this.finish(r, w);
        if (r.redo) await this.again(r);
      }
      this.failures = 0;
      if (this.down) this.log("The bucket answers again.");
      this.down = false;
    } catch (e) {
      r.holdUntil = this.ticks() + RETRY_MS;
      if (++this.failures === DOWN_AFTER) {
        this.down = true;
        this.log(`The bucket doesn't answer (${message(e)}). Nothing new until it does; the app shows NOAA's map meanwhile.`);
      } else if (!this.down) this.log(`${r.site.id}: ${message(e)}. Trying again.`);
    } finally {
      r.busy = false;
      this.running--;
      this.wake();
    }
  }

  /** Asks for the names of a radar's scans since the last one, and works out when to ask again. */
  private async look(r: Radar) {
    const first = r.off == null;
    const now = this.bucket.now();
    const files = await this.bucket.list(r.site.id, "N0B", first ? now - 45 * 60_000 : Math.max(r.last, now - TOPS_MAX_AGE_MS));
    // The clock is the bucket's from its first answer on.
    const then = this.bucket.now();
    for (const [i, f] of files.entries()) {
      const before = files[i - 1]?.time ?? (first ? 0 : r.last);
      if (before && f.time - before < LONGEST_STEP_MS) r.steps.push(f.time - before);
      r.lags.push(Math.max(0, f.put - f.time));
    }
    r.steps.splice(0, r.steps.length - 6);
    r.lags.splice(0, r.lags.length - 6);
    // In whole minutes, so that the list doesn't change all the time.
    r.maxAge = maxAge({ slow: r.steps.length ? Math.ceil((usual(r.steps) + usual(r.lags) + LATE_MS) / 60_000) * 60_000 : 0 });
    this.store.slow(r.site.id, r.maxAge > PIECE_MAX_AGE_MS ? r.maxAge : undefined);
    const fresh = files.filter((f) => f.time > r.last && then - f.time < r.maxAge).slice(first && !r.last ? -1 : -2);
    for (const file of fresh) r.fresh.push({ file, tries: 0 });
    if (!first) for (const f of fresh) this.done.late.push(then - f.put);
    r.last = Math.max(r.last, files.at(-1)?.time ?? 0);
    r.off = then - r.last > r.maxAge + OFF_AFTER_MS;

    r.misses = files.length ? 0 : r.misses + 1;
    // The shortest wait of late, but not the one time a file came sooner than all others.
    const lag = [...r.lags].sort((a, b) => a - b)[Math.min(1, r.lags.length - 1)] ?? 0;
    const until = r.last + Math.min(...r.steps) + lag - then;
    const wait = r.off ? 60_000 : Number.isFinite(until) && until > 0 ? until + 2_000 : r.misses < 6 ? 12_000 : 20_000;
    r.askAt = this.ticks() + wait;
  }

  private async fetch(r: Radar) {
    while (r.fresh.length) {
      const next = r.fresh[0]!;
      // Three tries, then the next scan.
      if (++next.tries > 3) {
        r.fresh.shift();
        continue;
      }
      const file = await this.bucket.get(next.file.key);
      r.fresh.shift();
      if (!file) continue;
      const t = this.ticks();
      // How long its classes have been there, or how long they'll still take if it's like the last times.
      const soon = next.file.put + Math.min(CLASSES_MS, ...r.behind) - this.bucket.now();
      r.waiting.push({ time: next.file.time, put: next.file.put, file: file.bytes, since: t, askAt: t + (r.behind.length ? Math.max(0, soon) : 0), sent: false });
      // While its classes are on the way.
      if (r.table) await this.higher(r, next.file.time);
    }
  }

  /** Gets a radar's newest higher beams. Nobody waits for one that isn't there: the one before does as well. */
  private async higher(r: Radar, time: number) {
    if (this.ticks() - r.extraAt < BEAMS_AGAIN_MS) return;
    r.extraAt = this.ticks();
    const get = async (product: Extra, also?: Extra) => {
      try {
        const file = (await this.bucket.list(r.site.id, product, Math.max(r.extra[product]?.time ?? 0, time - BEAMS_MAX_AGE_MS))).at(-1);
        const bytes = file && (await this.bucket.get(file.key));
        if (bytes) r.extra[product] = { time: file.time, file: bytes.bytes };
        const classes = file && also && (await this.bucket.get(keyOf(r.site.id, also, file.time)));
        if (classes) r.extra[also] = { time: file.time, file: classes.bytes };
      } catch {
        // The scan goes out without it.
      }
    };
    await Promise.all([get("N1B", "N1H"), ...(r.mountains ? (["NAB", "NBB", "N2B", "N3B"] as const).map((p) => get(p)) : [])]);
  }

  /** Sends a scan on as soon as its classes are there, or without them when that takes too long. */
  private async finish(r: Radar, w: Waiting) {
    const done = () => (r.waiting = r.waiting.filter((x) => x !== w));
    if (this.ticks() < this.fullUntil) {
      if (this.ticks() - w.since > CLASSES_LATEST_MS) done();
      w.askAt = this.fullUntil;
      return;
    }
    let classes: Uint8Array | null = null;
    let failed: unknown;
    try {
      const file = await this.bucket.get(keyOf(r.site.id, "N0H", w.time));
      if (file) {
        classes = file.bytes;
        if (!Number.isNaN(file.put)) r.behind.push(Math.max(0, file.put - w.put));
        r.behind.splice(0, r.behind.length - 4);
      }
    } catch (e) {
      failed = e;
    }
    const waited = this.ticks() - w.since;
    if (classes && r.table) {
      try {
        const alike = await this.bucket.get(keyOf(r.site.id, "N0C", w.time));
        if (alike) r.extra.N0C = { time: w.time, file: alike.bytes };
      } catch {
        // The one before does.
      }
    }
    if (classes || (!w.sent && waited >= CLASSES_MS)) {
      // One tries whether there's room again, the others wait for it.
      if (this.fullUntil > -Infinity) this.fullUntil = this.ticks() + REWRITE_MS;
      try {
        const whole = await this.publish(r, w.time, w.file, classes);
        if (whole) return void done();
      } catch (e) {
        if (e instanceof NotWritten) {
          this.cantWrite(e);
          return void (w.askAt = this.fullUntil);
        }
        // A broken file stays broken: the next scan is a few minutes away.
        this.done.broken++;
        this.log(`${r.site.id}: the scan of ${new Date(w.time).toISOString()} can't be used (${message(e)}).`);
        return void done();
      }
      w.sent = true;
    }
    if (waited > CLASSES_LATEST_MS) done();
    else w.askAt = this.ticks() + (w.sent ? 30_000 : 10_000);
    if (failed) throw failed;
  }

  /** One of a radar's files. Throws when it's broken, or something else than it says. */
  private read(r: Radar, bytes: Uint8Array, code: number): Level3Product {
    const p = parseLevel3(bytes);
    if (p.code !== code) throw new Error(`product ${p.code} instead of ${code}`);
    if (Math.abs(p.lat - r.site.lat) > 0.2 || Math.abs(p.lon - r.site.lon) > 0.2) throw new Error("it's from another place");
    return p;
  }

  /** The newest storm tops from before a scan that can be read, or null. */
  private async tops(r: Radar, time: number): Promise<{ time: number; put: number; tops: Level3Product } | null> {
    const oldest = time - TOPS_MAX_AGE_MS;
    try {
      const files = await this.bucket.list(r.site.id, "EET", Math.max(r.tops?.time ?? 0, oldest));
      for (const { key, time: at, put } of files.reverse()) {
        if (at > time || this.broken.has(key)) continue;
        const file = await this.bucket.get(key);
        if (!file) continue;
        try {
          const tops = this.read(r, file.bytes, 135);
          r.tops = { time: at, put, file: file.bytes };
          return { time: at, put, tops };
        } catch (e) {
          // Cut off in the bucket itself, now and then. Those from the volume before still help.
          this.broken.add(key);
          this.log(`${r.site.id}: the storm tops of ${new Date(at).toISOString()} can't be used (${message(e)}). The ones before stay.`);
        }
      }
    } catch {
      // The ones before still help.
    }
    return r.tops && r.tops.time >= oldest ? { time: r.tops.time, put: r.tops.put, tops: this.read(r, r.tops.file, 135) } : null;
  }

  /**
   * Whether a round of a radar can be used. When its filter against the ground fails, all beams of the round show hills,
   * and only the lowest one's correlation gives them away. A round that isn't known, after a start or when a scan was
   * left out, is looked at now; what can't be told isn't used.
   */
  private async well(r: Radar, time: number): Promise<boolean> {
    if (!r.sick.has(time)) {
      try {
        const [scan, alike] = await Promise.all([this.bucket.get(keyOf(r.site.id, "N0B", time)), this.bucket.get(keyOf(r.site.id, "N0C", time))]);
        r.sick.set(time, scan && alike ? isSick(this.read(r, scan.bytes, 153), this.read(r, alike.bytes, CODES.N0C)) : null);
      } catch {
        // Asked again with the next scan.
        return false;
      }
      for (const t of r.sick.keys()) if (time - t > 2 * BEAMS_MAX_AGE_MS) r.sick.delete(t);
    }
    return r.sick.get(time) === false;
  }

  /** How storms move around a radar at a time, as far as it and its neighbours know. */
  private moving(r: Radar, time: number, own = r.motion): Motion | null {
    const known = (m: Radar["motion"]) => m != null && Math.abs(time - m.time) < MOTION_MAX_AGE_MS;
    const near = r.neighbours.map((o) => o.motion).filter((m) => known(m));
    return agreed(known(own) ? own : null, near.slice(0, NEIGHBOURS) as Motion[]);
  }

  /** Cleans, cuts, packs and writes one scan. False when it went out without its classes, or couldn't without them. */
  private async publish(r: Radar, time: number, file: Uint8Array, classesFile: Uint8Array | null): Promise<boolean> {
    const above = await this.tops(r, time);
    const scan = this.read(r, file, 153);
    let classes: Level3Product | null = null;
    try {
      classes = classesFile && this.read(r, classesFile, 165);
    } catch {
      // As if it had none.
    }
    const tops = above?.tops ?? null;
    // With neither there's no telling birds from rain. Nothing goes out, and NOAA's map shows there.
    if (!classes && !tops) return false;
    const before = await this.store.between(r.site.id, time - MOTION_FROM_MS, time - MOTION_TO_MS);
    // After a start nobody knows yet, but the last piece says it.
    const then = this.moving(r, time) ?? before?.motion;
    const number = r.number + (classes ? 1 : 0);
    const at = { site: r.site.id, time, area: number };
    const table = classes && r.table ? await tableOf(this.rain!.tables, r.site.id) : null;
    let piece;
    if (table) {
      const extra = (product: Extra) => {
        const e = r.extra[product];
        try {
          return e && time - e.time < BEAMS_MAX_AGE_MS ? this.read(r, e.file, CODES[product]) : null;
        } catch {
          // A broken file: as if it had none.
          return null;
        }
      };
      const planes = (await this.rain!.forecast?.at(time)) ?? null;
      const alike = r.extra.N0C?.time === time ? extra("N0C") : null;
      if (alike) r.sick.set(time, isSick(scan, alike));
      // The higher beams and the tops may be from the round before.
      const rounds = [...new Set([above?.time, ...BEAMS.slice(1).map((b) => r.extra[b as Extra]?.time)])].filter((t) => t != null);
      const trusted = new Set<number>();
      for (const t of rounds) if (await this.well(r, t)) trusted.add(t);
      const higher = (product: Extra) => (r.extra[product] && trusted.has(r.extra[product].time) ? extra(product) : null);
      const next = higher("N1B");
      const judged = judge(
        { scan, classes, alike: extra("N0C"), sick: r.sick.get(time) ?? undefined, tops: above && r.sick.get(above.time) ? null : tops, above: next, aboveClasses: next && r.extra.N1H?.time === r.extra.N1B!.time ? higher("N1H") : null },
        BEAMS.slice(1).map((b) => (b === "N1B" ? next : higher(b as Extra))),
        table,
        planes,
        this.rain!.model,
      );
      piece = cutJudged(at, scan, evenOut(withoutShine(withoutFarms(judged), judged)), r.area!);
      if (!planes) this.done.unforeseen++;
    } else {
      const end = gatesWithin(scan, r.area!);
      // What the last scan couldn't tell. One without classes couldn't tell most, and says nothing about this one.
      const last = await this.store.between(r.site.id, time - r.maxAge, time - 1);
      const keep = clean(scan, classes, tops && then ? movedTops(tops, then, (time - above!.put) / 1000) : tops, end.reduce((a, b) => Math.max(a, b), 0), last && last.area & 1 ? last : null);
      piece = cut(at, scan, keep, end, r.sees, classes != null);
    }
    const moved = before && motion(before, piece);
    if (moved && time >= (r.motion?.time ?? 0)) r.motion = { ...moved, time };
    piece.motion = this.moving(r, time, moved && { ...moved, time });
    await this.store.put(r.site.id, time, number, pack(piece));
    this.fullUntil = -Infinity;
    if (this.store.newest(r.site.id)?.time === time) this.store.state(r.site.id, classes ? "ok" : "no classes");
    this.done.scans++;
    this.scans++;
    if (!classes) this.done.without++;
    return classes != null;
  }

  /** Cuts a radar's newest scan again after its area changed. */
  private async again(r: Radar) {
    const newest = this.store.newest(r.site.id);
    if (newest && (newest.area & ~1) >>> 0 !== r.number && this.bucket.now() - newest.time < r.maxAge) {
      const [file, classes] = await Promise.all([this.bucket.get(keyOf(r.site.id, "N0B", newest.time)), this.bucket.get(keyOf(r.site.id, "N0H", newest.time))]);
      if (file) {
        try {
          await this.publish(r, newest.time, file.bytes, classes?.bytes ?? null);
          this.done.again++;
        } catch (e) {
          if (e instanceof NotWritten) {
            this.cantWrite(e);
            r.holdUntil = this.fullUntil;
            return;
          }
          this.log(`${r.site.id}: couldn't cut the last scan again (${message(e)}).`);
        }
      }
    }
    r.redo = false;
  }

  /** Works the areas out again when a radar went off or came back. */
  private async areas() {
    const off = this.radars.filter((r) => r.off);
    const sourceDown = off.length > this.radars.length * MOST_OFF;
    if (sourceDown !== this.sourceDown) this.log(sourceDown ? `${off.length} radars have nothing new: that's the bucket, not the radars. The areas stay.` : "The radars are back.");
    this.sourceDown = sourceDown;
    for (const r of off) this.store.state(r.site.id, "off");
    if (sourceDown && this.working) return;
    const working = new Set(this.radars.filter((r) => sourceDown || !r.off).map((r) => r.site.id));
    const before = this.working;
    const changed = this.radars.filter((r) => !before || before.has(r.site.id) !== working.has(r.site.id));
    if (!changed.length) return;
    this.log(before ? `Radars that went off or came back: ${changed.map((r) => `${r.site.id} ${working.has(r.site.id) ? "on" : "off"}`).join(", ")}.` : `${working.size} of ${this.radars.length} radars work.`);
    const sites = this.radars.filter((r) => working.has(r.site.id)).map((r) => r.site);
    for (const r of this.radars) {
      if (before && !changed.some((c) => canMeet(c.site, r.site))) continue;
      r.area = ownArea(r.site, sites);
      r.number = areaNumber(r.area, r.sees, r.table ? this.rain!.version : 0);
      const newest = this.store.newest(r.site.id);
      r.redo = working.has(r.site.id) && newest != null && (newest.area & ~1) >>> 0 !== r.number;
      await new Promise((next) => setImmediate(next));
    }
    this.working = working;
  }

  private async upkeep(running: number) {
    const heard = this.bucket.heard;
    if (!heard) return;
    const t = this.ticks();
    // At the start: once every radar has been asked for.
    if (this.working || running > 60_000 || this.radars.every((r) => r.off != null)) await this.areas();
    // First what can go: on a full disk nothing else works before that.
    if (t - this.tidiedAt >= (this.full ? REWRITE_MS : TIDY_MS)) {
      this.tidiedAt = t;
      const full = this.full;
      this.full = false;
      try {
        await this.store.tidy(this.bucket.now(), full);
      } catch (e) {
        this.log(`Couldn't tidy up: ${message(e)}.`);
      }
    }
    if (t < Math.max(this.saveAt, this.fullUntil) || !(this.store.stale || heard - this.savedTime >= SAVE_LATEST_MS)) return;
    try {
      await this.store.save(heard);
      this.fullUntil = -Infinity;
      this.savedTime = heard;
      this.saveAt = t + SAVE_MS;
    } catch (e) {
      this.cantWrite(e);
    }
  }

  /** The app sees by the list's time that nothing comes, and shows NOAA's map. */
  private cantWrite(e: unknown) {
    this.full = true;
    this.fullUntil = this.ticks() + REWRITE_MS;
    if (this.ticks() - this.saidFullAt < RESAY_MS) return;
    this.saidFullAt = this.ticks();
    this.log(`Couldn't write (${message(e)}). The oldest scans go, and it's tried again every half a minute.`);
  }

  private report(before: { at: number; asked: number; bytes: number; cpu: NodeJS.CpuUsage }) {
    const { scans, without, unforeseen, again, broken, late } = this.done;
    const cpu = process.cpuUsage(before.cpu);
    const min = (this.ticks() - before.at) / 60_000;
    const mb = (n: number) => Math.round(n / 1e6);
    this.log(
      `${scans} scans in ${min.toFixed(0)} min (${without} without classes, ${this.rain ? `${unforeseen} without the forecast, ` : ""}${again} cut again, ${broken} broken), seen ${(middle(late) / 1000).toFixed(0)} s after they were there; ` +
        `${this.radars.filter((r) => r.off === false).length} radars on; ${((this.bucket.asked - before.asked) / min).toFixed(0)} questions a minute, ${mb(this.bucket.bytes - before.bytes)} MB in, ` +
        `${mb(this.store.bytes)} MB kept; ${((cpu.user + cpu.system) / 600 / min / 1000).toFixed(1)}% of a core, ${mb(process.memoryUsage.rss())} MB of memory.`,
    );
    this.done = { scans: 0, without: 0, unforeseen: 0, again: 0, broken: 0, late: [] };
    return { at: this.ticks(), asked: this.bucket.asked, bytes: this.bucket.bytes, cpu: process.cpuUsage() };
  }
}
