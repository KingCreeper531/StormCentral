/**
 * Level II volumes, opened while they download. A volume is a row of bzip2
 * records in scan order, each of which unpacks on its own, so the lowest tilt
 * is complete after an eighth of the file. A volume here is read a record at
 * a time, the download stops when nobody needs more of it, and goes on from
 * there (an HTTP range) when another tilt or the whole volume is asked for.
 * What comes out is the same as from `parseLevel2` with the whole file.
 *
 * Files that aren't packed that way (gzipped or plain, from the older
 * archive) are downloaded whole, as before.
 *
 * Nothing in here belongs to a browser: the page's decode worker and a
 * server open volumes in the same way.
 *
 *     const shelf = new VolumeShelf();
 *     const { sweep, complete, cuts } = await shelf.file(url).tilt("REF", 0.5);
 */
import { gunzipIfNeeded } from "./gzip";
import { cutReader, elevationsIn, isPacked, parseLevel2, parseLevel2Volume, recordSize, unpackRecord, volumeDay, volumeReader, VOLUME_HEADER, type Level2Options, type Level2Result, type Level2VolumeResult, type Moment } from "./level2";

export type Get = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<Response>;
export type Site = Level2Options["site"];

export interface ShelfOptions {
  /** `fetch`, or one that does more (a server's limits, a test's files). */
  get?: Get;
  /** Volumes kept for the next question whatever their size: the ones asked for last. */
  newest?: number;
  /** And older ones, as long as all of them together are under this many bytes (as downloaded; a gzipped file unzipped). */
  packedBytes?: number;
  /** Unpacked records kept for the next question, over all volumes. */
  unpackedBytes?: number;
  /** A file (or chunk), and a record or gzipped file once unpacked, may not be bigger than this: a server's guard, a page has no limit. */
  mostDownloaded?: number;
  mostUnpacked?: number;
}

/** Where a volume's bytes come from. */
interface Feed {
  /** The bytes after the last ones; null at the end. */
  next(): Promise<Uint8Array | null>;
  /** How many are still to come, when that's known. */
  left(): number | undefined;
  /** Nobody needs more for now. `next` goes on where it was. */
  pause(): void;
  /** About this many records will be needed. */
  expect(records: number): void;
  /** Back to the first byte. A `next` that's still waiting then gives null and moves nothing. */
  restart(): void;
}

/** The file isn't the one whose beginning was downloaded. */
class Changed extends Error {}

/** One file. */
class Download implements Feed {
  private at = 0;
  private size: number | undefined;
  private modified: string | null = null;
  private body: { reader: ReadableStreamDefaultReader<Uint8Array>; stop: AbortController } | null = null;
  /** Counts the restarts. */
  private life = 0;

  constructor(
    private readonly url: string,
    private readonly get: Get,
    private readonly most: number,
  ) {}

  private async open() {
    const stop = new AbortController();
    const from = this.at;
    const life = this.life;
    const res = await this.get(this.url, { signal: stop.signal, ...(from > 0 && { headers: { Range: `bytes=${from}-` } }) });
    if (this.life !== life) return stop.abort();
    const length = Number(res.headers.get("content-length") ?? NaN);
    const modified = res.headers.get("last-modified");
    if (!from) {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.size = Number.isFinite(length) ? length : undefined;
      this.modified = modified;
      if (length > this.most) {
        stop.abort();
        throw new Error("The file is too big");
      }
    } else if (res.status !== 206 || modified !== this.modified || (this.size !== undefined && length !== this.size - from)) {
      // The whole file again (a server that doesn't do ranges), a file that has changed or grown, or an error.
      stop.abort();
      if (res.ok || res.status === 416) throw new Changed("The file changed while it was read");
      throw new Error(`HTTP ${res.status}`);
    }
    if (!res.body) throw new Error("Empty answer");
    this.body = { reader: res.body.getReader() as ReadableStreamDefaultReader<Uint8Array>, stop };
  }

  async next() {
    if (this.size !== undefined && this.at >= this.size) return null;
    const life = this.life;
    let got: ReadableStreamReadResult<Uint8Array>;
    try {
      if (!this.body) await this.open();
      if (this.life !== life) return null;
      got = await this.body!.reader.read();
    } catch (e) {
      if (this.life !== life) return null;
      // Interrupted: an error now; whoever asks again goes on from here.
      this.body = null;
      throw e;
    }
    if (this.life !== life) return null;
    if (got.done) {
      this.body = null;
      if (this.size !== undefined && this.at < this.size) throw new Error("The download was cut off");
      this.size = this.at;
      return null;
    }
    this.at += got.value.length;
    if (this.at > this.most) {
      this.pause();
      throw new Error("The file is too big");
    }
    return got.value;
  }

  left() {
    return this.size === undefined ? undefined : this.size - this.at;
  }

  pause() {
    this.body?.stop.abort();
    this.body = null;
  }

  expect() {}

  restart() {
    this.pause();
    this.life++;
    this.at = 0;
    this.size = undefined;
  }
}

/** Chunks loaded at the same time (a browser opens six connections to a server at most). */
const AT_ONCE = 6;
/** And before the scan pattern has told how many are needed: the first tilt takes at least so many. */
const AT_FIRST = 4;

/** A volume that's still being scanned: small files, one after another, more of them as time goes on. */
class Chunks implements Feed {
  private at = 0;
  /** Counts the restarts. */
  private life = 0;
  private target = AT_FIRST;
  private readonly coming = new Map<number, Promise<Uint8Array>>();

  constructor(
    public urls: readonly string[],
    private readonly get: Get,
    private readonly most: number,
  ) {}

  private load(i: number): Promise<Uint8Array> {
    let p = this.coming.get(i);
    if (!p) {
      p = this.get(this.urls[i]!).then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (Number(res.headers.get("content-length")) > this.most) throw new Error("The file is too big");
        return new Uint8Array(await res.arrayBuffer());
      });
      p.catch(() => this.coming.delete(i));
      this.coming.set(i, p);
    }
    return p;
  }

  async next() {
    if (this.at >= this.urls.length) return null;
    const [i, life] = [this.at, this.life];
    for (let k = i + 1; k < Math.min(this.urls.length, this.target, i + AT_ONCE); k++) void this.load(k);
    let bytes: Uint8Array;
    try {
      bytes = await this.load(i);
    } catch (e) {
      if (this.life !== life) return null;
      throw e;
    }
    if (this.life !== life) return null;
    this.coming.delete(i);
    this.at = i + 1;
    return bytes;
  }

  left() {
    return this.at >= this.urls.length ? 0 : undefined;
  }

  pause() {}

  expect(records: number) {
    this.target = Math.max(this.target, records);
  }

  restart() {
    this.life++;
    this.at = 0;
  }
}

/** Bytes as they came, taken out in other lengths. */
class Queue {
  private parts: Uint8Array[] = [];
  length = 0;

  push(bytes: Uint8Array) {
    if (bytes.length) this.parts.push(bytes);
    this.length += bytes.length;
  }

  /** A copy of the next `n` bytes; they stay in line. */
  peek(n: number): Uint8Array {
    const out = new Uint8Array(Math.min(n, this.length));
    let at = 0;
    for (const p of this.parts) {
      if (at >= out.length) break;
      out.set(p.subarray(0, out.length - at), at);
      at += p.length;
    }
    return out;
  }

  take(n: number): Uint8Array {
    const out = this.peek(n);
    let left = out.length;
    while (left) {
      const p = this.parts[0]!;
      if (p.length <= left) this.parts.shift();
      else this.parts[0] = p.subarray(left);
      left -= Math.min(left, p.length);
    }
    this.length -= out.length;
    return out;
  }

  clear() {
    this.parts = [];
    this.length = 0;
  }
}

/** Unpacked records (null: corrupt), the last used up to a number of bytes. */
class Unpacked {
  private readonly kept = new Map<Uint8Array, Uint8Array | null>();
  bytes = 0;

  constructor(private readonly most: number) {}

  get(packed: Uint8Array): Uint8Array | null | undefined {
    const rec = this.kept.get(packed);
    if (rec !== undefined) {
      this.kept.delete(packed);
      this.kept.set(packed, rec);
    }
    return rec;
  }

  add(packed: Uint8Array, rec: Uint8Array | null) {
    this.kept.set(packed, rec);
    this.bytes += rec?.length ?? 0;
    for (const old of this.kept.keys()) {
      if (this.bytes <= this.most) return;
      this.drop(old);
    }
  }

  drop(packed: Uint8Array) {
    this.bytes -= this.kept.get(packed)?.length ?? 0;
    this.kept.delete(packed);
  }
}

/** What `cutReader` and `volumeReader` make. */
type Reader<R> = Omit<ReturnType<typeof cutReader>, "result"> & { result(): R };

/** A file may change under a reader so often before that's an error. */
const MAX_CHANGES = 3;

export class RadarVolume {
  /** Changes when there's more to read than before (a volume being scanned) or something else (a changed file): what was worked out from it is old then. */
  version = 0;
  /** Counts the times everything was dropped. */
  private life = 0;
  private changes = 0;
  /** The first bytes, once they're here. */
  private head: Uint8Array | null = null;
  /** The whole file, when it isn't packed in records. */
  private whole: Uint8Array | null = null;
  /** The same as it came, when it was gzipped: a fifth of the size. */
  private zipped: Uint8Array | null = null;
  /** Moments read along with another one, each for whoever asks for it next. */
  private readonly beside = new Map<Moment, { site: string; answer: Promise<Level2VolumeResult>; gone?: ReturnType<typeof setTimeout> }>();
  private readonly queue = new Queue();
  private records: Uint8Array[] = [];
  /** Per record: the elevation numbers in it, once it was unpacked (null: it always has to be read). */
  private inside: (number[] | null)[] = [];
  /** No more whole records: for now (more chunks may come), or for good. */
  private ended = false;
  private broken = false;
  private reading: Promise<void> | null = null;
  private users = 0;

  constructor(
    private readonly feed: Feed,
    private readonly unpacked: Unpacked,
    private readonly mostUnpacked: number,
    private readonly rested: () => void,
  ) {}

  /** A volume that's all here. */
  static of(file: Uint8Array): RadarVolume {
    let given = false;
    const feed: Feed = {
      next: async () => (given ? null : ((given = true), file)),
      left: () => (given ? 0 : file.length),
      pause: () => {},
      expect: () => {},
      restart: () => (given = false),
    };
    return new RadarVolume(feed, new Unpacked(UNPACKED_BYTES), Infinity, () => {});
  }

  /** Bytes this holds that came from the network. */
  get packedBytes() {
    return this.queue.length + (this.whole?.length ?? 0) + (this.zipped?.length ?? 0) + this.records.reduce((n, r) => n + r.length, 0);
  }

  get busy() {
    return this.users > 0;
  }

  /** The first cut at `angle` (±0.25°) that carries `moment`; `null` reads only the list of cuts. Downloads up to its end. */
  tilt(moment: Moment, angle: number | null, site?: Site): Promise<Level2Result> {
    return this.read(
      (head) => cutReader(head, moment, angle, { site }),
      (file) => parseLevel2(file, moment, angle, { site }),
    );
  }

  /**
   * Every cut of `moment`. `also`: a moment that will be asked for next. Nearly all of the time goes into unpacking the
   * records, so both are read at once, and the other one waits a while (KEPT_BESIDE_MS) for its question.
   */
  all(moment: Moment, site?: Site, also?: Moment): Promise<Level2VolumeResult> {
    const where = JSON.stringify(site);
    const there = this.beside.get(moment);
    if (there) this.leave(moment);
    // Given away once: whoever gets the sweeps may move them to another thread.
    if (there && there.site === where) return there.answer;
    if (!also || also === moment) return this.every(moment, site);
    const both = this.read<[Level2VolumeResult, Level2VolumeResult]>(
      (head) => {
        const [a, b] = [volumeReader(head, moment, { site }), volumeReader(head, also, { site })];
        return {
          ...a,
          get done() {
            return a.done && b.done;
          },
          read: (rec: Uint8Array) => (a.read(rec), b.read(rec)),
          skip: () => false,
          skipDamaged: () => (a.skipDamaged(), b.skipDamaged()),
          result: () => [a.result(), b.result()],
        };
      },
      (file) => [parseLevel2Volume(file, moment, { site }), parseLevel2Volume(file, also, { site })],
    );
    const answer = both.then((r) => r[1]);
    const mine: { site: string; answer: typeof answer; gone?: ReturnType<typeof setTimeout> } = { site: where, answer };
    this.leave(also);
    this.beside.set(also, mine);
    // It waits from when it's there. One that failed isn't kept.
    answer.then(
      () => this.beside.get(also) === mine && (mine.gone = setTimeout(() => this.leave(also), KEPT_BESIDE_MS)),
      () => this.beside.get(also) === mine && this.leave(also),
    );
    return both.then((r) => r[0]);
  }

  private every(moment: Moment, site?: Site): Promise<Level2VolumeResult> {
    return this.read(
      (head) => volumeReader(head, moment, { site }) as Reader<Level2VolumeResult>,
      (file) => parseLevel2Volume(file, moment, { site }),
    );
  }

  private leave(moment: Moment) {
    clearTimeout(this.beside.get(moment)?.gone);
    this.beside.delete(moment);
  }

  /** Several questions in a row: the download isn't stopped between them. */
  async use<T>(job: () => Promise<T>): Promise<T> {
    this.users++;
    try {
      const got = await job();
      this.changes = 0;
      return got;
    } finally {
      if (!--this.users) {
        this.feed.pause();
        this.rested();
      }
    }
  }

  /** Lets go of what was unpacked. */
  forget() {
    for (const r of this.records) this.unpacked.drop(r);
    for (const m of [...this.beside.keys()]) this.leave(m);
  }

  /** Keeps a gzipped file only as it came. The next question unzips it again. */
  zip() {
    if (this.zipped && !this.busy) this.head = this.whole = null;
  }

  /** There's more than before. */
  grown() {
    this.version++;
    for (const m of [...this.beside.keys()]) this.leave(m);
    if (this.whole || this.zipped) this.restart();
    else if (!this.broken) this.ended = false;
  }

  private restart() {
    this.forget();
    this.version++;
    this.life++;
    this.feed.restart();
    this.queue.clear();
    this.head = this.whole = this.zipped = null;
    this.records = [];
    this.inside = [];
    this.ended = this.broken = false;
  }

  private read<R>(make: (head: Uint8Array) => Reader<R>, plain: (file: Uint8Array) => R): Promise<R> {
    let life = this.life;
    const answer = async (): Promise<R> => {
      for (;;) {
        life = this.life;
        while (!this.head && this.life === life) await this.more();
        if (this.life !== life) continue;
        if (this.whole) return plain(this.whole);
        const head = this.head!;
        const reader = make(head);
        for (let i = 0; !reader.done; i++) {
          while (this.records.length <= i && !this.ended && this.life === life) await this.more();
          const packed = this.records[i];
          if (this.life !== life || !packed) break;
          const inside = this.inside[i];
          if (inside && reader.skip(inside)) continue;
          let rec = this.unpacked.get(packed);
          if (rec === undefined) {
            rec = unpackRecord(packed, this.mostUnpacked);
            this.unpacked.add(packed, rec);
          }
          this.inside[i] ??= rec && elevationsIn(rec, volumeDay(head));
          if (rec) reader.read(rec);
          else reader.skipDamaged();
          if (!i) this.feed.expect(reader.expected());
        }
        if (this.life === life) return reader.result();
      }
    };
    return this.use(() =>
      answer().catch((e: unknown) => {
        // Nothing useful has come yet (an error page, say): from the start next time. Only the first who's told says so: someone may be asking again already.
        if (this.life === life && !this.records.length) this.restart();
        throw e;
      }),
    );
  }

  /** Waits for the next record (or the head, or the whole file). Everyone waiting shares it. */
  private more(): Promise<void> {
    return (this.reading ??= this.step()
      .catch((e: unknown) => {
        if (!(e instanceof Changed) || ++this.changes > MAX_CHANGES) throw e;
        this.restart();
      })
      .finally(() => (this.reading = null)));
  }

  private async step(): Promise<void> {
    const life = this.life;
    /** Whether `n` bytes are in line. */
    const gather = async (n: number) => {
      while (this.queue.length < n) {
        const bytes = await this.feed.next();
        if (this.life !== life) return false;
        if (!bytes) return false;
        this.queue.push(bytes);
      }
      return true;
    };
    if (!this.head && this.zipped) {
      const file = await gunzipIfNeeded(this.zipped, this.mostUnpacked);
      if (this.life === life) this.head = this.whole = file;
      return;
    }
    if (!this.head) {
      const start = (await gather(VOLUME_HEADER + 7)) && this.queue.peek(VOLUME_HEADER + 7);
      if (this.life !== life) return;
      if (start && isPacked(start)) {
        this.queue.take(VOLUME_HEADER);
        this.head = start;
        return;
      }
      // Something else: all of it, unzipped.
      await gather(Infinity);
      if (this.life !== life) return;
      const came = this.queue.take(this.queue.length);
      const file = await gunzipIfNeeded(came, this.mostUnpacked);
      if (this.life !== life) return;
      this.head = this.whole = file;
      if (file !== came) this.zipped = came;
      return;
    }
    const word = (await gather(4)) && this.queue.peek(4);
    if (this.life !== life) return;
    const size = word ? recordSize(new DataView(word.buffer), 0) : 0;
    if (!size) {
      // An empty record is the end, whatever comes behind it.
      this.ended = true;
      this.broken = !!word;
      return;
    }
    // One that's cut short is the end of what has arrived. When the file says how long it is, there's no need to load the rest to know.
    const left = this.feed.left();
    if ((left !== undefined && this.queue.length + left < 4 + size) || !(await gather(4 + size))) {
      if (this.life === life) this.ended = true;
      return;
    }
    this.queue.take(4);
    this.records.push(this.queue.take(size));
  }
}

/** How long a moment that was read along waits for its question (ms): up to 15 MB. */
const KEPT_BESIDE_MS = 60_000;
/** A loop's scans for one worker. The older archive's files are up to 10 MB, 45 MB unzipped. */
const NEWEST = 4;
const PACKED_BYTES = 36_000_000;
const UNPACKED_BYTES = 20_000_000;

/** The volumes that were asked for lately, so the next tilt or moment doesn't download or unpack them again. */
export class VolumeShelf {
  private readonly volumes = new Map<string, { volume: RadarVolume; chunks?: Chunks }>();
  private readonly unpacked: Unpacked;

  constructor(private readonly options: ShelfOptions = {}) {
    this.unpacked = new Unpacked(options.unpackedBytes ?? UNPACKED_BYTES);
  }

  /** A finished volume. */
  file(url: string): RadarVolume {
    return this.find(url, () => ({ volume: this.open(new Download(url, this.get, this.options.mostDownloaded ?? Infinity)) })).volume;
  }

  /** A volume from its real-time chunks so far, in order. More of them later are added to the same volume. */
  live(urls: readonly string[]): RadarVolume {
    const found = this.find(urls[0]!, () => {
      const chunks = new Chunks(urls, this.get, this.options.mostDownloaded ?? Infinity);
      return { volume: this.open(chunks), chunks };
    });
    if (found.chunks && urls.length > found.chunks.urls.length) {
      found.chunks.urls = urls;
      found.volume.grown();
    }
    return found.volume;
  }

  /** The volume whose picture somebody looks at: of the older archive's gzipped files it's the only one that stays unzipped, so another tilt or product of it comes at once. */
  look(volume: RadarVolume) {
    this.shown = volume;
  }
  private shown: RadarVolume | null = null;

  /** What's held: downloaded, and unpacked. */
  get bytes() {
    let packed = 0;
    for (const { volume } of this.volumes.values()) packed += volume.packedBytes;
    return { packed, unpacked: this.unpacked.bytes };
  }

  private readonly get: Get = (url, init) => (this.options.get ?? fetch)(url, init);

  private open(feed: Feed) {
    return new RadarVolume(feed, this.unpacked, this.options.mostUnpacked ?? Infinity, () => this.tidy());
  }

  private find(key: string, make: () => { volume: RadarVolume; chunks?: Chunks }) {
    const found = this.volumes.get(key) ?? make();
    this.volumes.delete(key);
    this.volumes.set(key, found);
    return found;
  }

  /** Lets the volumes go that nobody asked for the longest, and those that never arrived. */
  private tidy() {
    for (const { volume } of this.volumes.values()) if (volume !== this.shown) volume.zip();
    let { packed } = this.bytes;
    let older = [...this.volumes.values()].filter((v) => v.volume.busy || v.volume.packedBytes).length - (this.options.newest ?? NEWEST);
    for (const [key, { volume }] of this.volumes) {
      const arrived = volume.busy || volume.packedBytes > 0;
      if (arrived) older--;
      if (volume.busy || (arrived && (older < 0 || packed <= (this.options.packedBytes ?? PACKED_BYTES)))) continue;
      packed -= volume.packedBytes;
      volume.forget();
      if (volume === this.shown) this.shown = null;
      this.volumes.delete(key);
    }
  }
}
