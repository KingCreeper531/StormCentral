/** The files of the squares: each is fetched once, and the last few stay in memory. */
import { LruCache } from "../lru";
import { decodeSquare, type Square, squareName, unzip } from "./format";
import { SQUARES } from "./squares";

/** About what two warnings and a look around the map need: at most 8 MB. */
const kept = new LruCache<Square>({ maxEntries: 24, maxBytes: 8_000_000, sizeOf: (s) => s.people.length * 8 + s.places.length * 250 });

/** Files on their way, and how many wait for each. */
const coming = new Map<string, { square: Promise<Square | null>; waiting: number; stop: AbortController }>();

/** A slow phone connection gets this long for a file as long as something comes in: the biggest has 90 kB. */
const TIMEOUT_MS = 20_000;
/**
 * A request nobody answers is lost, and a new one often gets through at once. So short that a second and a third fit
 * into the 20 seconds that the warning's card waits.
 */
const SILENT_MS = 6_000;
const AGAIN_MS = [500, 1_500];

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), done()), { once: true });
  });

/** The whole answer. Calls `heard` for every piece that comes in. */
async function read(res: Response, heard: () => void): Promise<Uint8Array> {
  const pieces: Uint8Array[] = [];
  let size = 0;
  for (const reader = res.body!.getReader(); ; heard()) {
    const { done, value } = await reader.read();
    if (done) break;
    pieces.push(value);
    size += value.length;
  }
  const whole = new Uint8Array(size);
  let at = 0;
  for (const piece of pieces) {
    whole.set(piece, at);
    at += piece.length;
  }
  return whole;
}

/** "gone": the server doesn't have it (the page is older than its files), so asking again won't help. */
async function fetchSquare(lat: number, lon: number, sum: string, signal: AbortSignal, cache: RequestCache): Promise<Square | "gone" | null> {
  const stop = new AbortController();
  const abort = () => stop.abort();
  const timer = setTimeout(abort, TIMEOUT_MS);
  let silence = setTimeout(abort, SILENT_MS);
  const heard = () => {
    clearTimeout(silence);
    silence = setTimeout(abort, SILENT_MS);
  };
  signal.addEventListener("abort", abort, { once: true });
  try {
    const res = await fetch(`/places/${squareName(lat, lon)}.${sum}.bin`, { signal: stop.signal, cache, priority: "low" });
    if (res.status === 404 || res.status === 410) return "gone";
    if (!res.ok) return null;
    heard();
    const bytes = await unzip(await read(res, heard), sum);
    return bytes && decodeSquare(bytes, lat, lon);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    clearTimeout(silence);
    signal.removeEventListener("abort", abort);
  }
}

async function keepTrying(lat: number, lon: number, sum: string, signal: AbortSignal): Promise<Square | null> {
  // Past the first time, the copy the browser kept may be the damaged one.
  let square = await fetchSquare(lat, lon, sum, signal, "default");
  for (const ms of AGAIN_MS) {
    if (square || signal.aborted) break;
    await pause(ms, signal);
    if (!signal.aborted) square = await fetchSquare(lat, lon, sum, signal, "reload");
  }
  return square === "gone" ? null : square;
}

/** Whether there is a file for this square. */
export const isListed = (lat: number, lon: number) => Object.hasOwn(SQUARES, squareName(lat, lon));

/** Reads a listed square. Null: it can't be read, or it is no longer wanted. The download only stops when nobody waits for it. */
export function loadSquare(lat: number, lon: number, signal?: AbortSignal): Promise<Square | null> {
  const name = squareName(lat, lon);
  const sum = SQUARES[name];
  if (!sum || signal?.aborted) return Promise.resolve(null);
  const have = kept.get(name);
  if (have) return Promise.resolve(have);

  let file = coming.get(name);
  if (!file) {
    const stop = new AbortController();
    const mine = { stop, waiting: 0, square: keepTrying(lat, lon, sum, stop.signal) };
    file = mine;
    coming.set(name, mine);
    void mine.square.then((square) => {
      if (coming.get(name) === mine) coming.delete(name);
      if (square) kept.set(name, square);
    });
  }
  const wanted = file;
  wanted.waiting++;
  if (!signal) return wanted.square;
  return new Promise((done) => {
    const leave = () => {
      if (--wanted.waiting === 0) {
        wanted.stop.abort();
        if (coming.get(name) === wanted) coming.delete(name);
      }
      done(null);
    };
    signal.addEventListener("abort", leave, { once: true });
    void wanted.square.then((square) => {
      signal.removeEventListener("abort", leave);
      if (!signal.aborted) done(square);
    });
  });
}

/** Forgets every file: for tests. */
export function forgetSquares() {
  kept.clear();
  for (const { stop } of coming.values()) stop.abort();
  coming.clear();
}
