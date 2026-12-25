import "server-only";
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { appendFile, stat } from "node:fs/promises";
import path from "node:path";
import { onCanadaList, type CanadaList, type EcccFeature } from "../feeds/canada-list";
import { keepDir } from "./hazard-packs-file";

/**
 * A record of Environment Canada's thunderstorm and tornado warnings, to learn from: whether one keeps its number
 * through its updates, and how soon it gets here (ARCHITECTURE.md, "Canada" among the notifications). And of its red ones
 * of any kind, whose first is still to be looked at. It costs Canada no
 * request: it hears of the list that our server loads for the map anyway. Nothing of the app goes by it.
 *
 * One line of JSON for each, not packed: the server can be stopped in the middle of a write, and then only that line is
 * lost. Whoever reads the file leaves out what isn't a whole line.
 */
export const STORMS_FILE = "canada-storms.jsonl";
/** Then it's enough: some five thousand of them. */
const MAX_BYTES = 20_000_000;
/** What was written before a restart is read back from so much of the file's end, and counts for a day. */
const TAIL_BYTES = 4_000_000;
const DAY_MS = 24 * 3_600_000;

type Line =
  /** `list`: when Canada put the list together. `at`: when it got here. `first`: from the first list since the server started, so it may have been out before. */
  | { list: string; at: string; first?: true; alert: EcccFeature }
  /** No longer on a list that is whole and could all be read, or no longer red. */
  | { list: string; at: string; gone: string };

/** Thunderstorms and tornadoes, and red ones of any kind: none of those has been seen here in real data. */
const isKept = ({ properties: p }: EcccFeature) => (p.alert_type === "warning" && /tornado|thunderstorm/i.test(p.alert_name_en ?? "")) || p.risk_colour_en?.toLowerCase() === "red";

/** What each list has to say that the one before hadn't. */
export function stormRecorder(known = new Map<string, string>()): (list: CanadaList, now: number) => Line[] {
  let first = true;
  return (list, now) => {
    const when = { list: list.asOf, at: new Date(now).toISOString() };
    const lines: Line[] = [];
    const listed = new Set<string>();
    for (const alert of list.features) {
      if (!alert.id || !isKept(alert)) continue;
      listed.add(alert.id);
      const says = JSON.stringify(alert);
      if (known.get(alert.id) === says) continue;
      known.set(alert.id, says);
      lines.push({ ...when, ...(first && { first }), alert });
    }
    first = false;
    if (list.partial || list.unread) return lines;
    for (const id of known.keys())
      if (!listed.has(id)) {
        known.delete(id);
        lines.push({ ...when, gone: id });
      }
    return lines;
  };
}

/** The storm warnings that were on the list by the file's last lines, as stormRecorder knows them, and whether its last line is whole. */
export function readBack(dir: string, now = Date.now()): { known: Map<string, string>; whole: boolean } {
  const known = new Map<string, string>();
  let fd: number;
  try {
    fd = openSync(path.join(dir, STORMS_FILE), "r");
  } catch {
    return { known, whole: true }; // none yet, or one that can't be written to either
  }
  try {
    const size = fstatSync(fd).size;
    const tail = Buffer.alloc(Math.min(size, TAIL_BYTES));
    readSync(fd, tail, 0, tail.length, size - tail.length);
    const text = tail.toString();
    for (const line of text.split("\n")) {
      try {
        const l = JSON.parse(line) as Line;
        if (!(now - Date.parse(l.at) < DAY_MS)) continue;
        if ("gone" in l) known.delete(l.gone);
        else known.set(l.alert.id!, JSON.stringify(l.alert));
      } catch {
        /* not a whole line */
      }
    }
    return { known, whole: !text || text.endsWith("\n") };
  } finally {
    closeSync(fd);
  }
}

/** Adds the lines at the file's end, in one go. False when it's full. */
export async function addLines(dir: string, lines: readonly Line[], { max = MAX_BYTES, before = "" } = {}): Promise<boolean> {
  const file = path.join(dir, STORMS_FILE);
  const text = before + lines.map((l) => `${JSON.stringify(l)}\n`).join("");
  const size = await stat(file).then(
    (s) => s.size,
    (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return 0;
      throw err;
    },
  );
  if (size + Buffer.byteLength(text) > max) return false;
  await appendFile(file, text, { mode: 0o600 });
  return true;
}

/** Keeps the record from now on. Once, when the server starts (ready.ts); nowhere but on our own server. */
export function recordStorms(dir = keepDir()): void {
  if (!dir) return;
  let writing = Promise.resolve();
  let over = false;
  const stop = (why: unknown) => {
    over = true;
    console.error(`[canada] no more storm warnings are written to ${path.join(dir, STORMS_FILE)}:`, why instanceof Error ? why.message : why);
  };
  let news: ReturnType<typeof stormRecorder>;
  let before = "";
  try {
    const last = readBack(dir);
    news = stormRecorder(last.known);
    if (!last.whole) before = "\n";
  } catch (err) {
    return stop(err);
  }
  onCanadaList((list) => {
    if (over) return;
    // One after the other. Whatever goes wrong here is said once and is no concern of the map's.
    let lines: Line[];
    try {
      lines = news(list, Date.now());
    } catch (err) {
      return stop(err);
    }
    if (!lines.length) return;
    writing = writing
      .then(async () => {
        if (over) return;
        if (!(await addLines(dir, lines, { before }))) stop("it's full");
        before = "";
      })
      .catch(stop);
  });
}
