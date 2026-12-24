import { mkdir, open, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { JOINED_FILE, JOINED_SITE, maxAge, pieceName, readPiece, type JoinedList, type JoinedRadar, type Piece } from "@/lib/radar/joined";
import type { Site } from "./area";
import type { Ticks } from "./bucket";

/** Scans stay in the list for this long (the longest loop), and their files a little longer: someone may have just got the list. */
export const KEEP_MS = 2 * 3_600_000;
const GRACE_MS = 10 * 60_000;
/** A scan is ready about this long after its start. */
const USUAL_MS = 100_000;
/** The newest stay, also when the disk is full. */
const LAST_MS = 30 * 60_000;
/** Never more than this on the disk; the oldest scans go first. Two hours of a stormy night are about 170 MB. */
const MOST_BYTES = 400_000_000;

interface Scan {
  time: number;
  area: number;
  bytes: number;
  /** When it was written, by `ticks`. Not known for what an earlier run left. */
  made?: number;
}

interface Radar {
  site: Site;
  /** Oldest first, one for each time. */
  scans: Scan[];
  state: JoinedRadar["state"];
  slow: number | undefined;
  mountains: boolean;
}

/** A file couldn't be written: the disk is full, or gone. The scan itself is fine. */
export class NotWritten extends Error {}

/** Writes beside it and renames: whoever reads gets the old file or the new one, whole, also if we are killed or the power goes. */
async function write(file: string, bytes: Uint8Array | string) {
  try {
    await mkdir(path.dirname(file), { recursive: true });
    const f = await open(`${file}.new`, "w");
    try {
      await f.writeFile(bytes);
      await f.sync();
    } finally {
      await f.close();
    }
    await rename(`${file}.new`, file);
  } catch (e) {
    // Half a file on a full disk only makes it fuller.
    await rm(`${file}.new`, { force: true }).catch(() => {});
    throw new NotWritten(e instanceof Error ? e.message : String(e));
  }
}

/** The folder the app reads: every radar's pieces, and the list of them. */
export class Store {
  private readonly radars = new Map<string, Radar>();
  /** Files that aren't in the list any more, and when (by `ticks`) they may go. */
  private readonly leaving = new Map<string, number>();
  private changed = true;

  constructor(
    readonly dir: string,
    sites: readonly Site[],
    private readonly ticks: Ticks,
  ) {
    for (const site of sites) this.radars.set(site.id, { site, scans: [], state: "off", slow: undefined, mountains: false });
  }

  /** Picks up what an earlier run left. The files are what counts: it may have been killed before it wrote the list. */
  async start() {
    await mkdir(this.dir, { recursive: true });
    const old = await readFile(path.join(this.dir, "latest.json"), "utf8")
      .then((t) => JSON.parse(t) as JoinedList)
      .catch(() => null);
    for (const name of await readdir(this.dir)) {
      if (!JOINED_SITE.test(name)) continue;
      const radar = this.radars.get(name);
      const listed = new Set(old?.radars?.[name]?.scans?.map(([time, area]) => pieceName(time, area)));
      const best = new Map<number, Scan & { rank: number; name: string }>();
      for (const file of await readdir(path.join(this.dir, name))) {
        const full = path.join(this.dir, name, file);
        const m = file.match(JOINED_FILE);
        if (!m || !radar) {
          // Half a file, or a radar that isn't one of ours any more. Anything else in there isn't from us.
          if (m || JOINED_FILE.test(file.replace(/\.new$/, ""))) await rm(full, { force: true });
          continue;
        }
        const { size, mtimeMs } = await stat(full);
        const scan = { time: +m[1]!, area: +m[2]!, bytes: size, rank: listed.has(file) ? Infinity : mtimeMs, name: file };
        const other = best.get(scan.time);
        const loser = other && (other.rank > scan.rank ? scan : other);
        if (loser) this.leaving.set(path.join(name, loser.name), this.ticks() + GRACE_MS);
        if (loser !== scan) best.set(scan.time, scan);
      }
      if (!radar) continue;
      radar.scans = [...best.values()].sort((a, b) => a.time - b.time).map(({ time, area, bytes }) => ({ time, area, bytes }));
      radar.state = old?.radars?.[name]?.state ?? "ok";
    }
  }

  newest(site: string): { time: number; area: number } | undefined {
    return this.radars.get(site)!.scans.at(-1);
  }

  /** A radar's scan in the list, by its time. */
  at(site: string, time: number) {
    return this.radars.get(site)!.scans.find((s) => s.time === time);
  }

  /** How old a radar's scans may get before they aren't drawn any more, ms. */
  maxAge(site: string) {
    return maxAge(this.radars.get(site)!);
  }

  /** The piece the app would have drawn at `time` for a radar: its newest scan that was ready `ago` (ms) before now. */
  async drawnAt(site: string, time: number, ago: number): Promise<Piece | null> {
    const then = this.ticks() - ago;
    const scan = this.radars.get(site)!.scans.findLast((s) => s.time <= time && time - s.time <= this.maxAge(site) && (s.made ?? then - (time - s.time) + USUAL_MS) <= then);
    return scan ? this.read(site, scan) : null;
  }

  private read(site: string, scan: Scan): Promise<Piece | null> {
    return readFile(path.join(this.dir, site, pieceName(scan.time, scan.area)))
      .then((b) => readPiece(gunzipSync(b)))
      .catch(() => null);
  }

  /** The newest of a radar's pieces from a stretch of time, or null when there's none (or it can't be read). */
  async between(site: string, from: number, to: number): Promise<Piece | null> {
    const scan = this.radars.get(site)!.scans.findLast((s) => s.time >= from && s.time <= to);
    return scan ? this.read(site, scan) : null;
  }

  /** Writes a piece. It takes the place of the same scan's earlier one, whose file stays a little longer. */
  async put(site: string, time: number, area: number, bytes: Uint8Array) {
    const radar = this.radars.get(site)!;
    const before = this.at(site, time);
    // A name never gets other content: browsers and Cloudflare may still have the first.
    if (before?.area === area) return;
    const name = pieceName(time, area);
    if (!this.leaving.delete(path.join(site, name))) await write(path.join(this.dir, site, name), bytes);
    if (before) this.leaving.set(path.join(site, pieceName(time, before.area)), this.ticks() + GRACE_MS);
    radar.scans = [...radar.scans.filter((s) => s.time !== time), { time, area, bytes: bytes.length, made: before?.made ?? this.ticks() }].sort((a, b) => a.time - b.time);
    this.changed = true;
  }

  /** How old a radar's scans may get: `ms` as in the list, or undefined for the usual. */
  slow(site: string, ms: number | undefined) {
    const radar = this.radars.get(site)!;
    if (radar.slow !== ms) this.changed = true;
    radar.slow = ms;
  }

  /** Whether a radar's scans are cleaned with its table. */
  mountains(site: string, known: boolean) {
    const radar = this.radars.get(site)!;
    if (radar.mountains !== known) this.changed = true;
    radar.mountains = known;
  }

  state(site: string, state: JoinedRadar["state"]) {
    const radar = this.radars.get(site)!;
    if (radar.state !== state) this.changed = true;
    radar.state = state;
  }

  /** Whether the list on the disk isn't what there is. */
  get stale() {
    return this.changed;
  }

  /** Writes the list. `time`: when the bucket was last heard from. */
  async save(time: number) {
    this.changed = false;
    const list: JoinedList = { time, radars: {} };
    for (const [id, { site, scans, state, slow, mountains }] of this.radars) {
      if (scans.length || state !== "off") list.radars[id] = { scans: scans.map((s) => [s.time, s.area]), state, lat: site.lat, lon: site.lon, ...(slow && { slow }), ...(mountains && { mountains }) };
    }
    try {
      await write(path.join(this.dir, "latest.json"), JSON.stringify(list));
    } catch (e) {
      this.changed = true;
      throw e;
    }
  }

  /**
   * Lets go of scans that are older than two hours `now` (or the oldest, when there's too much), then of files nobody can
   * still want. `full`: there's no room on the disk. Then a fifth of ours goes, and at once, but not the last half hour's.
   */
  async tidy(now: number, full = false) {
    let bytes = this.bytes;
    let oldest = now - KEEP_MS;
    const most = full ? bytes * 0.8 : MOST_BYTES;
    if (bytes > most) {
      for (const s of [...this.radars.values()].flatMap((r) => r.scans).sort((a, b) => a.time - b.time)) {
        if (bytes <= most || (full && s.time > now - LAST_MS)) break;
        bytes -= s.bytes;
        oldest = Math.max(oldest, s.time + 1);
      }
    }
    for (const [id, radar] of this.radars) {
      const gone = radar.scans.filter((s) => s.time < oldest);
      if (!gone.length) continue;
      radar.scans = radar.scans.filter((s) => s.time >= oldest);
      for (const s of gone) this.leaving.set(path.join(id, pieceName(s.time, s.area)), this.ticks() + GRACE_MS);
      this.changed = true;
    }
    // The list without them goes out first (`save`), the files after their time.
    for (const [file, at] of this.leaving) {
      if (at > this.ticks() && !full) continue;
      await rm(path.join(this.dir, file), { force: true });
      this.leaving.delete(file);
    }
  }

  get bytes() {
    let n = 0;
    for (const r of this.radars.values()) for (const s of r.scans) n += s.bytes;
    return n;
  }
}
