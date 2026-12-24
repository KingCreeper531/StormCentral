/** Runs rebuilt forecasts through the app's own code. In and out: one JSON object a line. Called by next_test.py. */
import { createReadStream, createWriteStream } from "node:fs";
import { createInterface } from "node:readline";
import { parseForecast } from "../../../src/lib/api/forecast-shape";
import { EUROPE_MODELS, mixEurope, parseEurope } from "../../../src/lib/eu-mix";

type Series = (number | null)[];
interface Case { key: string; now: number; elevation: number; time: number[]; days: number[]; best: Series; icon: Series; aifs: Series; ifs: Series }

const out = createWriteStream(process.argv[3]!);
for await (const line of createInterface({ input: createReadStream(process.argv[2]!) })) {
  const c = JSON.parse(line) as Case;
  const all = (v: number) => c.time.map(() => v);
  const of = (pick: (...v: number[]) => number) =>
    c.days.map((start, k) => {
      const v = c.best.filter((_, i) => c.time[i]! >= start && c.time[i]! < (c.days[k + 1] ?? start + 86_400));
      return v.length && v.every((x) => x != null) ? pick(...(v as number[])) : null;
    });
  const base = parseForecast(
    {
      latitude: 0, longitude: 0, elevation: c.elevation, timezone: "UTC", utc_offset_seconds: 0,
      current: { time: c.now, temperature_2m: c.best[c.time.indexOf(c.now)] },
      hourly: { time: c.time, temperature_2m: c.best, dew_point_2m: all(-60), apparent_temperature: c.best, wind_speed_10m: all(3), wind_gusts_10m: all(5), precipitation_probability: all(0) },
      daily: { time: c.days, temperature_2m_max: of(Math.max), temperature_2m_min: of(Math.min) },
    },
    c.now * 1000,
  );
  const models = parseEurope({ hourly: { time: c.time, ...Object.fromEntries([c.icon, c.aifs, c.ifs].map((s, k) => [`temperature_2m_${EUROPE_MODELS[k]}`, s])) } });
  const m = models ? mixEurope(base, models) : base;
  out.write(`${JSON.stringify({ key: c.key, high: [base.daily.tMax, m.daily.tMax], low: [base.daily.tMin, m.daily.tMin], temp: m.hourly.temp })}\n`);
}
out.end();
