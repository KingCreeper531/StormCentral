import "server-only";
/**
 * NOAA's ProbSevere, for the triangles of a rotation (./tvs-judge): how likely each storm of the 48 states is to make a
 * tornado. A public file every two minutes, some 300 KB, up to 1.6 MB. Our server reads the newest, once for everybody
 * and only when there's a triangle to ask about; no page and no app ever does.
 */
export const BUCKET = "https://noaa-mrms-pds.s3.amazonaws.com";
/** More than twice the largest seen: that isn't the file we know. */
export const MOST_BYTES = 4_000_000;
const LIST_BYTES = 200_000;
/** The rule would take one twice as old: here every triangle is large by then. One is out a minute and a half after its own time. */
const FILE_MS = 5 * 60_000;
/** For the list and the file together. */
const WAIT_MS = 4_000;

export interface ProbFile {
  key: string;
  /** The time in its name. */
  time: number;
  json: unknown;
}
const NAME = /^ProbSevere\/\d{8}\/MRMS_PROBSEVERE_(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)(\d\d)\.json$/;
const nameOf = (time: number) => {
  const [day, clock] = new Date(time).toISOString().replace(/[-:]/g, "").slice(0, 15).split("T") as [string, string];
  return `ProbSevere/${day}/MRMS_PROBSEVERE_${day}_${clock}.json`;
};
export function timeOf(key: string): number {
  const m = NAME.exec(key);
  if (!m) return NaN;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [number, number, number, number, number, number];
  return Date.UTC(y, mo - 1, d, h, mi, s);
}

/** A place on earth. With lat and lon swapped, most of the 48 states aren't. */
const isPlace = (p: unknown) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
/**
 * Whether every storm in it can be read. One that can't be would count as none for the rule, and it may be the storm that
 * was asked about. (Here, so that the rule stays as it was tested.)
 */
export function readable(file: unknown): boolean {
  try {
    const { features } = file as { features: { geometry: { type: string; coordinates: unknown[][] }; models: { probtor: { PROB: unknown } } }[] };
    return features.every(({ geometry: g, models }) => {
      const rings = g.type === "Polygon" ? [g.coordinates[0]] : g.type === "MultiPolygon" ? g.coordinates.map((c) => c[0] as unknown[]) : [];
      const pct = String(models.probtor.PROB).trim();
      return /^\d+(\.\d+)?$/.test(pct) && Number(pct) <= 100 && rings.length > 0 && rings.every((r) => r!.length > 3 && r!.every(isPlace));
    });
  } catch {
    return false;
  }
}

/** A body as text, given up on once it's larger than `most`. */
async function text(url: string, most: number, signal: AbortSignal): Promise<string> {
  const res = await fetch(url, { signal, cache: "no-store" });
  if (!res.ok || !res.body || Number(res.headers.get("content-length") ?? 0) > most) {
    await res.body?.cancel();
    throw new Error(res.ok ? "too large" : `answered ${res.status}`);
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop lets go of the rest.
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > most) throw new Error("too large");
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}

async function read(now: number, have: ProbFile | null): Promise<ProbFile> {
  const signal = AbortSignal.timeout(WAIT_MS);
  // Only the names since the oldest that may be used, also past midnight: the days follow each other in the list.
  const list = await text(`${BUCKET}/?list-type=2&prefix=${encodeURIComponent("ProbSevere/")}&start-after=${encodeURIComponent(nameOf(now - FILE_MS))}`, LIST_BYTES, signal);
  const newest = [...list.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => ({ key: m[1]!, time: timeOf(m[1]!) })).filter((f) => f.time >= now - FILE_MS).sort((a, b) => b.time - a.time)[0];
  if (!newest) throw new Error("none of the last 5 minutes");
  if (newest.key === have?.key) return have;
  const json: unknown = JSON.parse(await text(`${BUCKET}/${newest.key}`, MOST_BYTES, signal));
  if (!readable(json)) throw new Error("a storm that can't be read");
  return { ...newest, json };
}

/** One per server process: Next.js has this module more than once. */
const g = globalThis as typeof globalThis & { __stormcentralProbSevere?: { file: ProbFile | null; reading: Promise<ProbFile | null> | null; failing: boolean } };
const s = (g.__stormcentralProbSevere ??= { file: null, reading: null, failing: false });

/** The newest file, or null when it can't be had, is broken or too large. An older one never stands in for it. */
export function newestProbSevere(now: number): Promise<ProbFile | null> {
  return (s.reading ??= read(now, s.file)
    .then((file) => {
      s.failing = false;
      return (s.file = file);
    })
    .catch((err: unknown) => {
      if (!s.failing) console.warn(`[probsevere] every triangle stays large: ${err instanceof Error ? err.message : err}`);
      s.failing = true;
      return null;
    })
    .finally(() => (s.reading = null)));
}
