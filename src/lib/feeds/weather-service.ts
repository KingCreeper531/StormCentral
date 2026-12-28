/**
 * How the weather service answers this server, for whoever looks after it (/api/health, vps/trouble-tells.sh). Only what
 * is asked anyway counts: with nobody on the page nothing is asked, and then there's nothing to say.
 */
const HOST = "api.weather.gov";
const WINDOW_MS = 5 * 60_000;

type Question = "place" | "country";
interface State {
  /** The first failure since its last answer, and the last one; 0 for none. */
  failingSince: number;
  failedAt: number;
  /** When it refused a question (429 or 403), within the window. */
  refused: number[];
  /** When it last took a question only without the words we put in it: for a place with the point alone, for the country without the names. */
  misunderstood?: Partial<Record<Question, number>>;
}
/** One per process: Next.js has this module more than once. */
const g = globalThis as typeof globalThis & { __stormcentralWeather?: State };
const s = (g.__stormcentralWeather ??= { failingSince: 0, failedAt: 0, refused: [] });

/**
 * What came of one question. `status`: the HTTP status, or null for no answer at all. Whether it's silent goes by its
 * alerts alone: on December 28, 2026 those had only errors for a while, and the zones of a place were still answered.
 */
export function noteAnswer(host: string, status: number | null, path: string, now = Date.now()): void {
  if (host !== HOST) return;
  if (status === 429 || status === 403) {
    s.refused = [...s.refused.filter((at) => now - at < WINDOW_MS), now].slice(-100);
    return;
  }
  if (!path.startsWith("/alerts")) return;
  // A 400 or 404 is an answer too: a place it doesn't cover, a message it no longer has.
  if (status !== null && status < 500) {
    s.failingSince = s.failedAt = 0;
    return;
  }
  s.failingSince ||= now;
  s.failedAt = now;
}

/** It answered 400 to one of our questions as we ask it, and took it in plainer words. */
export const noteQuestionRefused = (of: Question, now = Date.now()) => void ((s.misunderstood ??= {})[of] = now);
/** Whether that has been so in the last hour. */
export const questionRefused = (of: Question, now = Date.now()): boolean => now - (s.misunderstood?.[of] ?? -Infinity) < 60 * 60_000;

/** "answering" (or not asked lately), "silent" after five minutes of nothing but failures, "refusing" after a few refusals within five minutes. */
export function weatherServiceState(now = Date.now()): "answering" | "silent" | "refusing" {
  if (s.failingSince && now - s.failingSince >= WINDOW_MS && now - s.failedAt < WINDOW_MS) return "silent";
  return s.refused.filter((at) => now - at < WINDOW_MS).length >= 3 ? "refusing" : "answering";
}
