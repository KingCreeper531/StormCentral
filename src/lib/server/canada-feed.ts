import "server-only";
import { randomBytes } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { appendFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { CAP_MOST, readCap } from "../feeds/canada-cap";
import { earlyOnes, type Caught, type Early, type Kept } from "../feeds/canada-early";
import { canadaIsNews, earlyInCanada } from "../feeds/canada-list";
import { trueNow } from "../feeds/true-time";
import { USER_AGENT } from "../feeds/upstream";
import { canadaRegions } from "./canada-regions";
import { fetchStraight } from "./fetch-straight";
import { keepDir } from "./hazard-packs-file";

/**
 * Environment Canada tells of each new warning file over a message feed (AMQP), within moments. Its usage policy asks for
 * exactly that: folders aren't to be asked whether something new is in them. So there's one connection for the whole
 * server, and each file is loaded once, when it's told of. What it brings goes in front of the list (feeds/canada-early.ts);
 * without the feed there's the list alone, as before.
 *
 * https://eccc-msc.github.io/open-data/en/usage-policy/ and .../en/msc-datamart/amqp/
 */
const HOST = "dd.weather.gc.ca";
const BROKER = `amqps://anonymous:anonymous@${HOST}:5671/?heartbeat=60`;
const EXCHANGE = "xpublic";
/** The folders of the warnings, whatever the day. */
const TOPIC = "v02.post.*.WXO-DD.alerts.cap.#";
/** What was told while the connection was gone waits there for so long. */
const QUEUE_MS = 10 * 60_000;
const [AGAIN_MS, AGAIN_MOST_MS] = [5_000, 5 * 60_000];
/** Only a connection that held for so long starts the waits anew: one that lets us in and drops us would be knocked on every 5 seconds. */
const HELD_MS = 5 * 60_000;
/** So many files at a time: an evening of storms has a hundred in a few minutes. */
const AT_ONCE = 4;

/**
 * Tornado and severe thunderstorm warnings have folders of their own, and are left to the list: there they had another kind
 * of number and an outline of the storm, not of the region (once, December 24, 2026). Read as a region's, one would go to
 * people 75 km away, and twice to those in it. Until a real file has been laid beside the list's entry of the same storm.
 */
const STORMS = "LAND|WATR";
const FILE = new RegExp(`^/?((?:[\\w-]+/){0,3}alerts/cap/\\d{8}/(?!${STORMS})[A-Z]{4}/\\d\\d/T_\\w+\\.cap)$`);

/** "20261225T150505.123 https://dd.weather.gc.ca/ /20261225/WXO-DD/alerts/cap/…/T_….cap": the file's address, always on their own server; null for anything else. */
export function fileOf(message: string): string | null {
  const file = message.trim().split(/\s+/).find((x) => x.endsWith(".cap"));
  const [, at] = FILE.exec(file ?? "") ?? [];
  return at ? `https://${HOST}/${at}` : null;
}

/** They ask for a name, and not to be sent "no-cache", which a request that isn't to be stored says by itself. It stops reading at what no real file comes near. */
export async function load(url: string): Promise<string> {
  const res = await fetchStraight(url, { cache: "no-store", headers: { "User-Agent": USER_AGENT, "Cache-Control": "max-age=60" }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  if (Number(res.headers.get("content-length")) > CAP_MOST) {
    await res.body.cancel().catch(() => {});
    throw new Error("larger than any warning");
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  const from = res.body.getReader();
  for (let next = await from.read(); !next.done; next = await from.read()) {
    if ((size += next.value.length) > CAP_MOST) {
      await from.cancel().catch(() => {});
      throw new Error("larger than any warning");
    }
    parts.push(next.value);
  }
  return Buffer.concat(parts).toString("utf8");
}

/** Loads the files one was told of, a few at a time and each once, and hands on what they say. */
export function reader(early: Early, load: (url: string) => Promise<string>, news: () => void, wait = 3_000) {
  const seen = new Set<string>();
  const queue: string[] = [];
  let running = 0;
  const read = async (url: string) => {
    try {
      const xml = await load(url).catch(() => new Promise<string>((ok, no) => setTimeout(() => load(url).then(ok, no), wait)));
      if (early.add(readCap(xml), trueNow())) news();
    } catch (err) {
      // The list has it in time.
      console.error(`[canada] ${url.split("/").at(-1)} couldn't be read:`, err instanceof Error ? err.message : err);
    }
  };
  const next = () => {
    while (running < AT_ONCE && queue.length) {
      running++;
      void read(queue.shift()!).finally(() => {
        running--;
        next();
      });
    }
  };
  return (message: string) => {
    const url = fileOf(message);
    if (!url || seen.has(url)) return;
    seen.add(url);
    if (seen.size > 5_000) seen.delete(seen.values().next().value!);
    queue.push(url);
    next();
  };
}

/** One line for each message whose warning the list got after its file: from it one can count what the files win. */
export const EARLY_FILE = "canada-early.jsonl";
const MAX_BYTES = 20_000_000;
function recorder(dir: string): (c: Caught) => void {
  let writing = Promise.resolve();
  let last = "";
  let over = false;
  return (c) => {
    // One region stands for all of the message.
    const key = `${c.event}|${c.sent}|${c.isNew}`;
    if (over || key === last) return;
    last = key;
    writing = writing.then(async () => {
      const file = path.join(dir, EARLY_FILE);
      const size = await stat(file).then((s) => s.size, () => 0);
      if (size > MAX_BYTES) return void (over = true);
      await appendFile(file, `${JSON.stringify(c)}\n`, { mode: 0o600 });
    }).catch((err: unknown) => {
      over = true;
      console.error(`[canada] no more is written to ${EARLY_FILE}:`, err instanceof Error ? err.message : err);
    });
  };
}

/** What the files said, for the server that starts next: without it a warning would be taken back until the list has it, and told again. */
export const HELD_FILE = "canada-held.json";
/** Every region of Canada at once would have some 6 MB. */
const HELD_MOST = 20_000_000;
export function readHeld(dir: string): Kept | null {
  try {
    const file = path.join(dir, HELD_FILE);
    if (statSync(file).size > HELD_MOST) return null;
    const { held, ended } = JSON.parse(readFileSync(file, "utf8")) as Kept;
    return Array.isArray(held) && Array.isArray(ended) ? { held, ended } : null;
  } catch {
    return null; // none yet, or half a one
  }
}
/** Writes it anew after each change, one after the other and each whole: a server that is stopped meanwhile leaves the one before. */
export function keeper(dir: string, kept: () => Kept): () => void {
  let [writing, again, told] = [false, false, false];
  const write = async () => {
    const mine = path.join(dir, `${HELD_FILE}.${process.pid}.new`);
    try {
      await writeFile(mine, JSON.stringify(kept()), { mode: 0o600 });
      await rename(mine, path.join(dir, HELD_FILE));
    } catch (err) {
      await rm(mine, { force: true }).catch(() => {});
      if (!told) console.error(`[canada] can't write ${HELD_FILE}, a restart forgets what the files said:`, err instanceof Error ? err.message : err);
      told = true;
    }
  };
  return () => {
    again = true;
    if (writing) return;
    writing = true;
    void (async () => {
      while (again) {
        again = false;
        await write();
      }
      writing = false;
    })();
  };
}

/** Until the connection ends, for whatever reason. */
export async function listen(broker: string, name: string, told: (message: string) => void, started: () => void): Promise<void> {
  const { connect } = await import("amqplib");
  const connection = await connect(broker, { timeout: 20_000, servername: HOST });
  const ended = new Promise<void>((done) => connection.once("close", () => done()));
  connection.on("error", () => {}); // "close" follows
  try {
    const channel = await connection.createChannel();
    channel.on("error", () => void connection.close().catch(() => {}));
    await channel.assertQueue(name, { durable: false, autoDelete: false, expires: QUEUE_MS });
    await channel.bindQueue(name, EXCHANGE, TOPIC);
    await channel.prefetch(50);
    await channel.consume(name, (m) => {
      // Null: they took the queue away.
      if (!m) return void connection.close().catch(() => {});
      channel.ack(m);
      told(m.content.toString());
    });
  } catch (err) {
    void connection.close().catch(() => {});
    throw err;
  }
  started();
  await ended;
}

const g = globalThis as typeof globalThis & { __stormcentralCanadaFeed?: true };

/** Connects again and again until `stop`: soon after one that held, else after waits that double. Says each change once. */
export async function keepListening(connect: (started: () => void) => Promise<void>, wait: (ms: number) => Promise<void>, stop: () => boolean = () => false, now = Date.now): Promise<void> {
  let next = AGAIN_MS;
  let said: string | null = null;
  const say = (what: string, error?: unknown) => {
    if (said === what) return;
    said = what;
    if (what === "on") console.log("[canada] hears of new warning files");
    else console.error("[canada] no word of new warning files, the list goes on alone:", error instanceof Error ? error.message : (error ?? "the connection ended"));
  };
  while (!stop()) {
    let since: number | null = null;
    let holds: NodeJS.Timeout | undefined;
    let error: unknown;
    try {
      await connect(() => {
        since = now();
        // One that lets us in and drops us isn't worth two lines each time.
        if (next === AGAIN_MS) say("on");
        else holds = setTimeout(() => say("on"), HELD_MS).unref();
      });
    } catch (err) {
      error = err;
    }
    clearTimeout(holds);
    if (since != null && now() - since >= HELD_MS) next = AGAIN_MS;
    else say("off", error);
    await wait(next);
    next = Math.min(next * 2, AGAIN_MOST_MS);
  }
}

/** The files' own memory, with what it had before the server started. */
export function withHeld(dir = keepDir(), regionOf = canadaRegions(), now = trueNow()): Early {
  if (!dir) return earlyOnes(regionOf);
  const keep = keeper(dir, () => early.kept());
  const early: Early = earlyOnes(regionOf, recorder(dir), keep);
  try {
    const before = readHeld(dir);
    if (before) early.restore(before, now);
  } catch (err) {
    console.error(`[canada] ${HELD_FILE} can't be used:`, err instanceof Error ? err.message : err);
  }
  return early;
}

/** From now on, on our own server only (ready.ts), and only with `CANADA_FEED=on`. Whatever goes wrong here, the list goes on alone. */
export function hearCanada(): void {
  if (g.__stormcentralCanadaFeed || process.env.CANADA_FEED !== "on") return;
  g.__stormcentralCanadaFeed = true;
  let early: Early;
  try {
    early = withHeld();
  } catch (err) {
    return console.error("[canada] Canada's regions can't be read, the list goes on alone:", err instanceof Error ? err.message : err);
  }
  earlyInCanada(early);
  const told = reader(early, load, canadaIsNews);
  // They ask for a name that says whose it is. The same until the server ends, so that what comes meanwhile waits.
  const name = `q_anonymous.subscribe.canada_alerts.stormcentral_${randomBytes(6).toString("hex")}`;
  void keepListening(
    (started) => listen(BROKER, name, told, started),
    (ms) => new Promise((r) => void setTimeout(r, ms).unref()),
  );
}
