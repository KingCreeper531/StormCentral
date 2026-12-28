/**
 * Asking SMN's server for its radar pictures, the way its terms want it: under our own name, one request at a time, each
 * picture once for everybody, no more often than a new one can be there, and only while somebody looks. What its
 * firewall refuses stays refused for an hour, and after three refusals in a row for a day.
 */
const BASE = "https://smn.conagua.gob.mx/tools";
const LIST = `${BASE}/PHP/RDA/static/php/RDA_repository.php?dir=ecos&type=json`;
const NAME = "StormCentral radar";
const MIN = 60_000;
/** A new scan every 6 to 9 minutes (measured on December 28, 2026). */
const LIST_MS = 5 * MIN;
const APART_MS = 20_000;
const REFUSED_MS = 60 * MIN;
const OFTEN_REFUSED_MS = 24 * 60 * MIN;
/** Nobody has looked for so long: nothing is asked for. */
const LOOKED_MS = 10 * MIN;
/** An older scan isn't worth a request: the map would show a gap all the same. */
export const FRESH_MS = 20 * MIN;
/** What a loop goes back. */
const KEEP_MS = 4 * 60 * MIN;
const MOST_BYTES = 2_000_000;

export interface Scan {
  at: number;
  /** The file as SMN sent it. */
  file: Uint8Array;
}
export interface Held {
  /** The time of the newest scan SMN lists, also when it's old or its picture isn't here; null: none known. */
  listed: number | null;
  /** Oldest first. */
  scans: Scan[];
}

/** `CATE_CMAX_REFL_220_N005_20261228_190415.gif` with its kind and time (UTC); null for other names. */
export function nameOf(file: string): { kind: string; at: number } | null {
  const m = file.match(/^([A-Z]{4}_[A-Z0-9]{4}_[A-Z]{4}_\w{3}_\w{4})_(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)(\d\d)\.(?:gif|png)$/);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(2).map(Number) as [number, number, number, number, number, number];
  const at = Date.UTC(y, mo - 1, d, h, mi, s);
  return Number.isFinite(at) ? { kind: m[1]!, at } : null;
}

const isPng = (b: Uint8Array) => b.length > 100 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;

export class SmnPictures {
  readonly held = new Map<string, Held>();
  private looked = 0;
  private asked = 0;
  private listAt = 0;
  private waitUntil = 0;
  private refusals = 0;
  private due: { kind: string; at: number; file: string }[] = [];
  private busy = false;

  constructor(
    kinds: readonly string[],
    private readonly get: typeof fetch = fetch,
  ) {
    for (const k of kinds) this.held.set(k, { listed: null, scans: [] });
  }

  look(now: number) {
    this.looked = now;
  }

  /** Whether we stay away because their server refused us. */
  away(now: number): boolean {
    return now < this.waitUntil;
  }

  /** At most one request. Called every few seconds. */
  async tick(now: number): Promise<"list" | "picture" | "refused" | null> {
    for (const h of this.held.values()) while (h.scans.length && h.scans[0]!.at < now - KEEP_MS) h.scans.shift();
    if (this.busy || this.away(now) || now - this.looked > LOOKED_MS || now - this.asked < APART_MS) return null;
    this.due = this.due.filter((d) => now - d.at <= FRESH_MS);
    const next = this.due.shift();
    if (!next && now - this.listAt < LIST_MS) return null;
    this.busy = true;
    this.asked = now;
    try {
      if (next) {
        const file = await this.ask(`${BASE}/GUI/visor_radares_v3/ecos/${next.file}`);
        if (!isPng(file)) throw new Error("no picture");
        this.held.get(next.kind)!.scans.push({ at: next.at, file });
      } else {
        this.listAt = now;
        const list: unknown = JSON.parse(new TextDecoder().decode(await this.ask(LIST)));
        if (!Array.isArray(list)) throw new Error("no list");
        this.read(list.filter((x) => typeof x === "string"), now);
      }
      this.refusals = 0;
      return next ? "picture" : "list";
    } catch {
      // Their firewall answers 200 with a page that says no; a server that is down is left alone just as long.
      this.due = [];
      this.waitUntil = now + (++this.refusals >= 3 ? OFTEN_REFUSED_MS : REFUSED_MS);
      return "refused";
    } finally {
      this.busy = false;
    }
  }

  private read(files: string[], now: number) {
    const newest = new Map<string, { kind: string; at: number; file: string }>();
    for (const file of files) {
      const n = nameOf(file);
      if (n && this.held.has(n.kind) && n.at <= now + MIN && n.at > (newest.get(n.kind)?.at ?? 0)) newest.set(n.kind, { ...n, file });
    }
    for (const [kind, h] of this.held) {
      const n = newest.get(kind);
      if (!n) continue;
      h.listed = n.at;
      if (now - n.at <= FRESH_MS && n.at > (h.scans.at(-1)?.at ?? 0)) this.due.push(n);
    }
  }

  private async ask(url: string): Promise<Uint8Array> {
    const res = await this.get(url, { headers: { "User-Agent": NAME }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30_000) });
    if (!res.ok || Number(res.headers.get("content-length") ?? 0) > MOST_BYTES) {
      await res.body?.cancel();
      throw new Error(`${res.status}`);
    }
    const b = new Uint8Array(await res.arrayBuffer());
    if (b.length > MOST_BYTES) throw new Error("too large");
    return b;
  }
}
