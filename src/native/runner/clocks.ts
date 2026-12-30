import type { Forecast } from "../../lib/api/forecast-shape";
import { LONG_DAYS } from "../../lib/alerting/format";
import { zoneInUS } from "../../lib/us-clocks";
import { clockInZone } from "../../lib/us-hours";

/**
 * The background script's engine has no Intl, and the page's first sentence says its hours by it. This has the few things that
 * sentence asks for, and throws at all others, which leaves the sentence out (`hourSentence`): the clock of one place, by
 * where it lies in the US and by the forecast's offset elsewhere, and the phone's. clocks.test.ts holds it to the real one.
 */
export function withClocks<T>(f: Pick<Forecast, "lat" | "lon" | "us" | "timezone" | "utcOffsetSeconds">, run: () => T): T {
  const g = globalThis as { Intl?: unknown };
  if (g.Intl) return run();
  const zone = f.us ? zoneInUS(f) : undefined;
  const offset = (off: number) => {
    const m = Math.abs(off / 60);
    return `GMT${off ? `${off < 0 ? "-" : "+"}${Math.floor(m / 60)}${m % 60 ? `:${String(m % 60).padStart(2, "0")}` : ""}` : ""}`;
  };
  const there = (ms: number) => (zone ? clockInZone(zone, ms) : { off: f.utcOffsetSeconds, letters: offset(f.utcOffsetSeconds) });
  const here = (ms: number) => ({ off: -new Date(ms).getTimezoneOffset() * 60, letters: "" });
  class DateTimeFormat {
    constructor(
      private locale: string | undefined,
      private o: Intl.DateTimeFormatOptions = {},
    ) {
      if (o.timeZone && o.timeZone !== f.timezone) throw new RangeError(o.timeZone);
    }
    private at(when: number | Date) {
      const ms = Number(when);
      const { off, letters } = (this.o.timeZone ? there : here)(ms);
      return { d: new Date(ms + off * 1000), letters };
    }
    format(when: number | Date): string {
      const { d, letters } = this.at(when);
      const { weekday, hour, minute, hourCycle, timeZoneName, ...rest } = this.o;
      const es = !!this.locale?.startsWith("es");
      if (Object.keys(rest).some((k) => k !== "timeZone")) throw new Error("not known here");
      if (weekday === "long" && !hour) return LONG_DAYS[es ? "es" : "en"][d.getUTCDay()]!;
      if (hour !== "numeric" || minute !== "2-digit" || weekday || (timeZoneName && !letters)) throw new Error("not known here");
      const [h, m] = [d.getUTCHours(), String(d.getUTCMinutes()).padStart(2, "0")];
      const clock = hourCycle === "h23" ? `${String(h).padStart(2, "0")}:${m}` : `${h % 12 || 12}:${m}\u00a0${es ? (h < 12 ? "a.m." : "p.m.") : h < 12 ? "AM" : "PM"}`;
      return timeZoneName ? `${clock} ${letters}` : clock;
    }
    formatToParts(when: number | Date) {
      const { d } = this.at(when);
      return Object.entries({ month: d.getUTCMonth() + 1, day: d.getUTCDate(), year: d.getUTCFullYear(), hour: d.getUTCHours(), minute: d.getUTCMinutes() }).map(([type, value]) => ({ type, value: String(value) }));
    }
    resolvedOptions() {
      return { timeZone: "" };
    }
  }
  // `Intl.DateTimeFormat()` is asked without `new` too.
  g.Intl = { DateTimeFormat: new Proxy(DateTimeFormat, { apply: (Made, _this, args: [string?, Intl.DateTimeFormatOptions?]) => new Made(...args) }) };
  try {
    return run();
  } finally {
    delete g.Intl;
  }
}
