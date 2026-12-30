/**
 * How close was the forecast? The daily run (README.md has the rules).
 *
 *   RECORD_DIR   the checked-out forecast-record-data branch (default record/out)
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LEADS, WINDOW, type MeasuredDay, type SavedDay } from "../src/lib/forecast-record";
import airports from "./airports.json";
import { runOnce, type Station } from "./run";

const dir = process.env.RECORD_DIR || "record/out";
/** As far back as a count reaches, and the days ahead before that. */
const KEEP = WINDOW + LEADS + 12;

function read<T extends { day: string }>(folder: string): T[] {
  const at = join(dir, folder);
  if (!existsSync(at)) return [];
  const files = readdirSync(at).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
  const out: T[] = [];
  let begun = false;
  files.forEach((f, i) => {
    // The first forecast says since when; of the rest only as far back as they count.
    if (begun && i < files.length - KEEP) return;
    try {
      const day = JSON.parse(readFileSync(join(at, f), "utf8")) as T;
      out.push(day);
      begun ||= !("ours" in day) || Object.keys(day.ours as object).length > 0;
    } catch {
      warn(`${folder}/${f} can't be read.`);
    }
  });
  return out;
}

/** Seen on the run's page; it fails nothing and mails nobody. */
const warn = (text: string) => console.log(`::warning::${text.replaceAll("\n", " ")}`);

/** One airport to a line, so a day's file can be looked at. */
const lines = (o: object) => `${JSON.stringify(o).replace(/(\]\]|null\]|\]|\{),?"(?=[A-Z0-9]{3}":)/g, (m) => `${m.slice(0, -1)}\n"`)}\n`;

function write(folder: string, day: string, o: object) {
  mkdirSync(join(dir, folder), { recursive: true });
  const text = lines(o);
  JSON.parse(text);
  writeFileSync(join(dir, folder, `${day}.json`), text);
}

const out = await runOnce(
  airports as Station[],
  { saved: read<SavedDay>("forecasts"), measured: read<MeasuredDay>("measured") },
  {
    json: async (url) => {
      const res = await fetch(url, { headers: { "User-Agent": "StormCentral (github.com/KingCreeper531/StormCentral)", Accept: "application/json" }, signal: AbortSignal.timeout(60_000) });
      if (!res.ok) {
        // Open-Meteo says which allowance is used up: the minute's, the hour's or the day's.
        const { reason } = (await res.json().catch(() => ({}))) as { reason?: unknown };
        throw new Error(`${res.status} from ${new URL(url).host}${typeof reason === "string" ? `: ${reason}` : ""}`);
      }
      return res.json();
    },
    heights: async (name) => readFileSync(`public/valleys/${name}.txt`, "utf8"),
    wait: (ms) => new Promise((r) => setTimeout(r, ms)),
    now: Date.now,
    warn,
  },
);
mkdirSync(dir, { recursive: true });
if (out.forecasts) write("forecasts", out.forecasts.day, out.forecasts);
for (const m of out.measured) write("measured", m.day, m);
writeFileSync(join(dir, "record.json"), lines(out.record));

const said = out.forecasts;
console.log(said ? `Saved ${said.day}: ours for ${Object.keys(said.ours).length} airports, the Weather Service's for ${Object.keys(said.nws).length}, ${said.calls} Open-Meteo calls today.${said.short ? " A short day." : ""}` : "No forecasts to save.");
console.log(`Read ${out.measured.map((m) => m.day).join(", ") || "no new reports"}. Counted days: ${out.record.days}.`);
if (out.base) writeFileSync(join(process.env.RUNNER_TEMP || dir, "base-changed"), out.base);
if (out.failed) {
  // The workflow fails on this once the files are published.
  writeFileSync(join(process.env.RUNNER_TEMP || dir, "record-failed"), "");
}
