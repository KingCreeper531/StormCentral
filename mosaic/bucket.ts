import { l3Time } from "@/lib/pro/nexrad/aws";

/** A clock that only goes forward. This computer's time of day can be wrong, or be set right in the middle. */
export type Ticks = () => number;

export interface File {
  key: string;
  /** Scan start, from the name. */
  time: number;
  /** When it was put there. */
  put: number;
}

const ANSWER_MS = 20_000;
/** The largest files are about half a megabyte. */
const MOST_BYTES = 4_000_000;
/** A radar whose clock is this far off names its scans after a time they weren't made at: those are left alone. */
const AHEAD_MS = 2 * 60_000;
const BEHIND_MS = 30 * 60_000;

const pad = (n: number) => String(n).padStart(2, "0");
/** `JKL_N0B_2026_12_23_20_10_11` */
export function keyOf(site: string, product: string, time: number): string {
  const d = new Date(time);
  return [site, product, d.getUTCFullYear(), pad(d.getUTCMonth() + 1), pad(d.getUTCDate()), pad(d.getUTCHours()), pad(d.getUTCMinutes()), pad(d.getUTCSeconds())].join("_");
}

/** NOAA's public bucket of Level III files (lib/pro/nexrad/aws.ts has the address), and the time it is there. */
export class Bucket {
  /** The bucket's clock minus ours. */
  private ahead: number | null = null;
  /** When it last gave a list or a file, by its own clock. 0: never. */
  heard = 0;
  /** Questions asked and bytes received so far. */
  asked = 0;
  bytes = 0;

  constructor(
    private readonly address: string,
    private readonly ticks: Ticks = () => performance.now(),
    private readonly load: typeof fetch = fetch,
  ) {}

  /** The time of day by the bucket's clock, or this computer's until it has answered once. */
  now(): number {
    return this.ahead == null ? Date.now() : this.ticks() + this.ahead;
  }

  private async ask(path: string): Promise<Response> {
    this.asked++;
    const res = await this.load(`${this.address}/${path}`, { signal: AbortSignal.timeout(ANSWER_MS), cache: "no-store" });
    const date = Date.parse(res.headers.get("date") ?? "");
    if (res.status < 500 && !Number.isNaN(date)) {
      // It says whole seconds: only a real difference moves the clock.
      const ahead = date + 500 - this.ticks();
      if (this.ahead == null || Math.abs(ahead - this.ahead) > 2_000) this.ahead = ahead;
    }
    return res;
  }

  /** A radar's files of one product after a time, oldest first. Files named after a time that can't be right are left out. */
  async list(site: string, product: string, after: number): Promise<File[]> {
    const prefix = `${site}_${product}_`;
    const res = await this.ask(`?list-type=2&max-keys=100&prefix=${prefix}&start-after=${keyOf(site, product, after)}`);
    const text = await res.text();
    if (!res.ok || !text.includes("<ListBucketResult")) throw new Error(`The bucket's list answered ${res.status}`);
    this.heard = this.now();
    return [...text.matchAll(/<Key>([^<]+)<\/Key>\s*<LastModified>([^<]+)<\/LastModified>/g)]
      .map((m) => ({ key: m[1]!, time: l3Time(m[1]!), put: Date.parse(m[2]!) }))
      .filter((f) => f.key.startsWith(prefix) && f.time > after && f.put - f.time > -AHEAD_MS && f.put - f.time < BEHIND_MS);
  }

  /** A file and when it was put there, or null when it isn't there (yet). */
  async get(key: string): Promise<{ bytes: Uint8Array; put: number } | null> {
    const res = await this.ask(key);
    if (res.status === 404) {
      await res.body?.cancel();
      return null;
    }
    const said = Number(res.headers.get("content-length") ?? 0);
    if (!res.ok || said > MOST_BYTES) {
      await res.body?.cancel();
      throw new Error(res.ok ? `${key} is ${said} bytes` : `${key} answered ${res.status}`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    this.bytes += bytes.length;
    this.heard = this.now();
    return { bytes, put: Date.parse(res.headers.get("last-modified") ?? "") };
  }
}
