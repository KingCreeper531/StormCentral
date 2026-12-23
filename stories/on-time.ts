/**
 * An outside timer starts the stories on time (shorts/cron-job-org.ts). GitHub's own schedule, often hours late, is
 * the backup: it writes them only when they aren't out yet.
 */
const HOUR = 3_600_000;
/** The timer keeps Eastern time and GitHub's schedule UTC, so in summer the timer is an hour ahead of it. */
const AHEAD = 2 * HOUR;

/** Whether the stories a schedule like "25 11 * * *" (UTC) was due to write have been published since. */
export function alreadyOut(updated: string, cron: string, now: number): boolean {
  const [minute, hour] = cron.split(" ").map(Number);
  const today = new Date(now).setUTCHours(hour!, minute!, 0, 0);
  const due = today <= now ? today : today - 24 * HOUR;
  // Anything it can't read is false: better written twice than not at all.
  return Date.parse(updated) >= due - AHEAD;
}
