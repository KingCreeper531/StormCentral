/**
 * The weather along a drive: `POST /drive` with { from, to, leave }, only from this machine (the app's server asks, at
 * /api/drive). A process of its own beside our forecast's (forecast-server/), whose files it only reads: a long drive or
 * the roads' memory can't slow the forecast down or take it along when something goes wrong.
 *
 * Where somebody goes is in the question's body, so it's in no address, and it isn't written down or kept anywhere.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { constants, setPriority } from "node:os";
import path from "node:path";
import { runsIn } from "../forecast-server/load";
import { Run } from "../forecast-server/store";
import { insideOutline } from "../src/lib/us-outline-exact";
import { closedEdges, drive, edgesAbroad, type Question } from "./drive";
import { Roads } from "./roads";

const DIR = path.resolve(process.env.FORECAST_DIR ?? "./forecast-data");
const ROADS = path.resolve(process.env.DRIVE_ROADS ?? "./roads.bin");
const HOST = process.env.DRIVE_HOST ?? "127.0.0.1";
const PORT = Number(process.env.DRIVE_PORT ?? 8091);
const HOUR = 3_600_000;
/** As for a place's forecast (forecast-server/serve.ts): older than this, there's no weather. */
const OLDEST = 14 * HOUR;
const LOOK_EVERY = 10_000;
/** Somebody may still be reading an older run. */
const CLOSE_AFTER = 30_000;
/** One at a time, as it's one core's work; who is further back than this comes again later. */
const LINE = 40;
/** Leaving up to two days ahead: the hourly forecast of snow and ice goes no further. */
const AHEAD = 48 * HOUR;

let runs: Run[] = [];
let seen = "";

/** Opens the newest whole run and an update that came after it, when they have changed. */
async function look(): Promise<void> {
  const [whole, update] = [(await runsIn(DIR))[0], (await runsIn(DIR, "update"))[0]];
  const sign = `${whole} ${update}`;
  if (sign === seen) return;
  // With a broken file of the drive's own the rest is still good: then those hours count as not known (weather.ts).
  const open = async (name: string | undefined) => {
    if (!name) return null;
    const folder = path.join(DIR, name);
    return await Run.open(folder, true)
      .catch((err) => (console.error(`${name} without what's for drives: ${String(err)}`), Run.open(folder)))
      .catch(() => null);
  };
  const [w, u] = [await open(whole), await open(update)];
  if (!w && !u) return;
  const old = runs;
  runs = [u, w].filter((r) => r !== null).sort((a, b) => b.info.began - a.info.began);
  // A run that couldn't be opened is tried again at the next look.
  seen = w && (u || !update) ? sign : "";
  setTimeout(() => void Promise.all(old.map((r) => r.close())).catch(() => {}), CLOSE_AFTER).unref();
}

const recent = () => runs.filter((r) => Date.now() - r.info.began < OLDEST);

const isPlace = (p: unknown): p is Question["from"] => {
  const { lat, lon } = (p ?? {}) as { lat?: unknown; lon?: unknown };
  return typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon);
};

async function bodyOf(req: IncomingMessage): Promise<unknown> {
  let text = "";
  for await (const piece of req) {
    text += piece;
    if (text.length > 1_000) throw new Error("Too long");
  }
  return JSON.parse(text);
}

const answer = (res: ServerResponse, status: number, body: object) => {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
};

let waiting = 0;
let turn: Promise<unknown> = Promise.resolve();

async function main() {
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  const roads = await Roads.open(ROADS);
  const closed = closedEdges(roads);
  const abroad = edgesAbroad(roads);
  const empty = closed.filter((c) => !c.edges.size).map((c) => c.closure.name);
  if (empty.length) console.error(`No road found for the winter closure of ${empty.join(", ")}: a way may go over it`);
  await look();
  setInterval(() => void look().catch((err) => console.error(String(err))), LOOK_EVERY).unref();

  createServer((req, res) => {
    void (async () => {
      if (req.method === "GET" && req.url === "/status") return answer(res, 200, { roads: roads.built, runs: runs.map((r) => new Date(r.info.began).toISOString()), current: recent().length > 0, memoryMb: Math.round(process.memoryUsage().rss / 1e6) });
      if (req.method !== "POST" || req.url !== "/drive") return answer(res, 404, { error: "Not here" });
      const q = (await bodyOf(req).catch(() => null)) as Partial<Question> | null;
      if (!q || !isPlace(q.from) || !isPlace(q.to) || typeof q.leave !== "number") return answer(res, 400, { error: "from, to and leave are needed" });
      if (q.leave < Date.now() - HOUR || q.leave > Date.now() + AHEAD) return answer(res, 400, { error: "leave is too early or too late" });
      if (!insideOutline(q.from.lat, q.from.lon) || !insideOutline(q.to.lat, q.to.lon)) return answer(res, 422, { error: "outside" });
      if (waiting >= LINE) return answer(res, 503, { error: "busy" });
      waiting++;
      const mine = turn.then(() => (res.destroyed ? null : drive(q as Question, roads, closed, abroad, recent())));
      turn = mine.catch(() => {});
      try {
        const got = await mine;
        if (got === "too long") answer(res, 422, { error: got });
        else if (got) answer(res, 200, got);
        else answer(res, 404, { error: "no way" });
      } finally {
        waiting--;
      }
    })().catch((err) => {
      // Never the question itself.
      console.error("A drive failed:", err instanceof Error ? err.message : "");
      if (!res.headersSent) answer(res, 500, { error: "failed" });
    });
  }).listen(PORT, HOST, () => console.log(`Drives on ${HOST}:${PORT}, roads of ${roads.built || "an unknown day"}`));
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
