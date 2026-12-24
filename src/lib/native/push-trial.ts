/**
 * What the trial of fast warnings on a real phone has shown so far (android/.../PushTrial.java notes the messages).
 * Google judges an app by how its messages went, so every state a phone can be in has to be seen often enough.
 */

/** When it came, how long it took (both ms), and what the phone was doing (the numbers below, added up). */
export type TrialEntry = [at: number, took: number, what: number];

export const IN_USE = 1;
export const ASLEEP = 2;
export const SAVER = 4;
export const MOBILE = 8;
export const RESTARTED = 16;
/** Google handed it over as an unimportant one: those wait while a phone sleeps. */
export const LOWERED = 32;
export const SHOWN = 64;
export const TEST = 128;

/** So many messages in a state before it says anything, and this share of them within so many ms. */
export const ENOUGH = 20;
export const SHARE = 0.95;
export const ON_TIME_MS = 30_000;

const STATES: { label: string; in: (what: number) => boolean }[] = [
  { label: "Screen on", in: (w) => (w & IN_USE) !== 0 },
  { label: "Screen off", in: (w) => (w & (IN_USE | ASLEEP)) === 0 },
  { label: "Deep sleep", in: (w) => (w & (IN_USE | ASLEEP)) === ASLEEP },
  { label: "Battery saver", in: (w) => (w & SAVER) !== 0 },
  { label: "Mobile data", in: (w) => (w & MOBILE) !== 0 },
  { label: "Restarted, app not opened", in: (w) => (w & RESTARTED) !== 0 },
  { label: "All messages", in: () => true },
];

export interface TrialRow {
  label: string;
  count: number;
  onTime: number;
  /** ms, null without a message. */
  slowest: number | null;
  lowered: number;
  /** "open" until there are enough, unless it can't pass any more. */
  verdict: "open" | "good" | "bad";
}

export function trialRows(log: readonly TrialEntry[]): TrialRow[] {
  return STATES.map((state) => {
    const those = log.filter(([, , what]) => state.in(what));
    const onTime = those.filter(([, took]) => took <= ON_TIME_MS).length;
    const lowered = those.filter(([, , what]) => what & LOWERED).length;
    const enough = those.length >= ENOUGH;
    return {
      label: state.label,
      count: those.length,
      onTime,
      slowest: those.length ? Math.max(...those.map(([, took]) => took)) : null,
      lowered,
      verdict: lowered || (enough && onTime < SHARE * those.length) ? "bad" : enough ? "good" : "open",
    };
  });
}

/** How many of the messages were tests, and how many of the others had something to show: Google minds those that don't. */
export function kindsOf(log: readonly TrialEntry[]) {
  const warnings = log.filter(([, , what]) => !(what & TEST));
  return { tests: log.length - warnings.length, warnings: warnings.length, shown: warnings.filter(([, , what]) => what & SHOWN).length };
}

/** Everything as text, to send on. Times are UTC. */
export function trialText(trial: { missed: number; tests: number; pause: number; log: readonly TrialEntry[] }, unreadable: number): string {
  const { tests, warnings, shown } = kindsOf(trial.log);
  const rows = trialRows(trial.log).map((r) => [r.label, r.count, r.onTime, r.slowest == null ? "" : Math.round(r.slowest / 1000), r.lowered, r.verdict].join("\t"));
  const each = trial.log.map(([at, took, what]) => [new Date(at).toISOString().slice(0, 19), took, what].join("\t"));
  return [
    `warnings ${warnings}, shown ${shown}, missed ${trial.missed}, tests ${tests} of ${trial.tests}, unreadable ${unreadable}, longest pause between regular checks ${Math.round(trial.pause / 60_000)} min`,
    "",
    "state\tmessages\twithin 30 s\tslowest s\tlowered\tverdict",
    ...rows,
    "",
    "time\ttook ms\tphone",
    ...each,
  ].join("\n");
}
