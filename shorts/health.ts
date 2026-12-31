/**
 * The daily health check (.github/workflows/health.yml): one run that fails
 * when something is wrong, instead of a stream of failed runs or a silent
 * outage. It checks the things that have broken before:
 *
 *   - the YouTube refresh token, and that a Short went up in the last day
 *   - the Anthropic API key the Shorts' narration uses
 *   - the website and the app answering, the app's database, its warnings for closed phones, its mailbox,
 *     its server's clock and the server itself, and the programs that work for it on the second server
 *   - the website's code pages being there, not the plain page that stands in for them
 *   - whether breaking news can load and read the warnings (its own runs, every 10 minutes, never fail for that)
 *   - a backup of the database from the last three days (.github/workflows/backup.yml)
 *   - failed runs of the posting workflows in the last day (one that has worked again for hours is only told)
 *
 * Problems fail the run; warnings only show in the run's summary. Every check
 * is skipped, not failed, when its secret isn't set.
 */
import { appendFileSync } from "node:fs";
import type { PushState } from "../src/lib/server/push/watch";
import { findEvents, type Trouble } from "./kinds/breaking";
import { ANTHROPIC_API, ANTHROPIC_VERSION } from "./anthropic";
import { accessToken, credentialsFromEnv, passing } from "./youtube";

export type Level = "ok" | "warn" | "problem" | "skip";
export interface Check {
  name: string;
  level: Level;
  detail: string;
}

const DAY = 86_400_000;
/** A Short goes up every morning; longer than this without one is a problem. */
export const UPLOAD_HOURS = 30;
/** The workflows whose failures mean something didn't post. */
export const WATCHED = ["youtube-shorts.yml", "youtube-breaking.yml", "youtube-retry.yml"];

type Fetch = typeof fetch;

/** The newest upload's age as a check. */
export function uploadCheck(publishedAt: string | null, now = Date.now()): Check {
  const name = "Latest YouTube upload";
  if (!publishedAt) return { name, level: "problem", detail: "No uploads found on the channel." };
  const hours = Math.round((now - Date.parse(publishedAt)) / 3_600_000);
  return hours > UPLOAD_HOURS
    ? { name, level: "problem", detail: `${hours} hours ago (${publishedAt}): the daily Shorts aren't going up.` }
    : { name, level: "ok", detail: `${hours} hours ago.` };
}

/** Without a failure for this long, and working now, a workflow counts as mended. */
export const MENDED_HOURS = 6;
/** A workflow's failed runs of the last day; `last`: the newest one's time; `works`: the newest finished run went well. */
export interface Failures {
  n: number;
  last?: string;
  works?: boolean;
}

/** Failed runs of the watched workflows as a check: a few are warnings, a run of them is a problem, unless it's over. */
export function failuresCheck(failed: Record<string, Failures>, now = Date.now()): Check {
  const name = "Posting workflows (last 24 h)";
  const bad = Object.entries(failed).filter(([, f]) => f.n > 0);
  if (!bad.length) return { name, level: "ok", detail: "No failed runs." };
  const mended = (f: Failures) => !!f.works && !!f.last && now - Date.parse(f.last) > MENDED_HOURS * 3_600_000;
  const total = bad.reduce((s, [, f]) => s + (mended(f) ? 0 : f.n), 0);
  return { name, level: total >= 3 ? "problem" : "warn", detail: bad.map(([w, f]) => `${w}: ${f.n} failed${mended(f) ? `, the last at ${f.last}; it works again` : ""}`).join(", ") };
}

/** Whether the morning outlook was looked at lately and had nothing to post: its run leaves a marker (youtube-shorts.yml, "Mark today as looked at"). */
async function quietLately(env: Record<string, string | undefined>, f: Fetch, now: number): Promise<boolean> {
  const res = await f(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/actions/caches?per_page=100&sort=created_at&direction=desc&key=shorts-posted-et-outlook-`, {
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) return false;
  const { actions_caches: markers = [] } = (await res.json()) as { actions_caches?: { key: string; created_at: string }[] };
  return markers.some((m) => m.key.includes("-quiet-") && now - Date.parse(m.created_at) <= UPLOAD_HOURS * 3_600_000);
}

async function youtube(env: Record<string, string | undefined>, f: Fetch, now: number): Promise<Check[]> {
  const creds = credentialsFromEnv(env);
  if (!creds) return [{ name: "YouTube", level: "skip", detail: "The YouTube secrets aren't set." }];
  let token: string;
  try {
    token = await accessToken(creds);
  } catch (err) {
    // Google not answering says nothing about the token.
    if (passing(err)) throw err;
    return [{ name: "YouTube refresh token", level: "problem", detail: `Rejected: ${err instanceof Error ? err.message : err}. The YT_REFRESH_TOKEN secret needs a new refresh token, made with the same YT_CLIENT_ID and YT_CLIENT_SECRET.` }];
  }
  const out: Check[] = [{ name: "YouTube refresh token", level: "ok", detail: "Works." }];
  const api = "https://www.googleapis.com/youtube/v3";
  const auth = { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) };
  // 2 quota units: the channel's uploads playlist, then its newest item.
  const ch = (await (await f(`${api}/channels?part=contentDetails&mine=true`, auth)).json()) as { items?: { contentDetails?: { relatedPlaylists?: { uploads?: string } } }[] };
  const uploads = ch.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) return [...out, { name: "Latest YouTube upload", level: "warn", detail: "Couldn't find the channel's uploads." }];
  const newest = await f(`${api}/playlistItems?part=contentDetails&maxResults=1&playlistId=${uploads}`, auth);
  if (!newest.ok) return [...out, { name: "Latest YouTube upload", level: "warn", detail: `YouTube answered ${newest.status}.` }];
  const items = (await newest.json()) as { items?: { contentDetails?: { videoPublishedAt?: string } }[] };
  const upload = uploadCheck(items.items?.[0]?.contentDetails?.videoPublishedAt ?? null, now);
  // Only asked when it matters. When GitHub doesn't say, the problem stands.
  if (upload.level === "problem" && upload.detail.includes("hours ago") && (await quietLately(env, f, now).catch(() => false))) {
    return [...out, { ...upload, level: "ok", detail: `${upload.detail.split(" ago")[0]} ago; the last look at the outlook found nothing to post.` }];
  }
  return [...out, upload];
}

async function anthropicKey(env: Record<string, string | undefined>, f: Fetch): Promise<Check> {
  const name = "Anthropic API key (weather stories, Shorts narration)";
  if (!env.ANTHROPIC_API_KEY) return { name, level: "skip", detail: "ANTHROPIC_API_KEY isn't set (no weather stories; the Shorts use the plain script)." };
  // Listing models costs nothing and proves the key works.
  const res = await f(`${ANTHROPIC_API}/models?limit=1`, { headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": ANTHROPIC_VERSION }, signal: AbortSignal.timeout(20_000) });
  if (res.ok) return { name, level: "ok", detail: "Works." };
  // A rejected key stops the weather stories altogether: a problem. Anything else (Anthropic busy or down) is passing.
  return res.status === 401 || res.status === 403
    ? { name, level: "problem", detail: `Rejected (${res.status}): no weather stories until the ANTHROPIC_API_KEY secret has a working key.` }
    : { name, level: "warn", detail: `Anthropic answered ${res.status}; the weather stories and Shorts narration may fail until it recovers.` };
}

const APP = "https://app.stormcentralwx.com";

async function sites(f: Fetch): Promise<Check[]> {
  return Promise.all(
    ["https://www.stormcentralwx.com", APP].map(async (url) => {
      const name = url.replace("https://", "");
      const ask = (address: string) => f(address, { redirect: "follow", signal: AbortSignal.timeout(20_000) });
      try {
        const t0 = Date.now();
        const res = await ask(url);
        const detail = `Up (${Date.now() - t0} ms).`;
        if (!res.ok) return { name, level: "problem" as const, detail: `Answered ${res.status}.` };
        // The app's page can be Cloudflare's copy (next.config.ts), so the server itself is asked as well: this is never kept.
        if (url === APP) {
          const health = await ask(`${APP}/api/health`);
          if (!health.ok || !(await health.text()).includes('"ok":true')) return { name, level: "problem" as const, detail: `The page loads, but its server doesn't say it's up (${health.status}).` };
        }
        return { name, level: "ok" as const, detail };
      } catch (err) {
        return { name, level: "problem" as const, detail: `Down: ${err instanceof Error ? err.message : err}` };
      }
    }),
  );
}

/**
 * The code pages of the website (scripts/code-site). When they can't be made, the website goes out with a plain page in their place, and
 * nobody would hear of it: this file has git's checksum when they are up, and "none" when they aren't.
 */
async function codePages(f: Fetch): Promise<Check> {
  const name = "Code pages of the website";
  const res = await f("https://www.stormcentralwx.com/code/website.txt", { signal: AbortSignal.timeout(20_000) });
  const up = res.ok && /^[0-9a-f]{40}$/.test((await res.text()).trim());
  return up
    ? { name, level: "ok", detail: "Up." }
    : { name, level: "problem", detail: "A plain page stands in their place: they couldn't be made with the website's last change. Cloudflare's build log says why; \"Retry deployment\" there makes them again." };
}

interface Health {
  /** Null when none is configured; versions before December 2026 don't say. */
  database?: "up" | "down" | "checking" | null;
  /** The watcher that wakes phones for warnings (src/lib/server/push/watch.ts); versions before 2027 don't say. */
  push?: PushState;
  /** Whether its mails go out (src/lib/server/mailer.ts): left out while it doesn't know, and where there's no mailbox. */
  mail?: "sending" | "refused";
  /** (src/lib/feeds/true-time.ts) */
  clock?: "right" | "checking" | { offBySeconds: number };
  /** Whether the server itself needs a look (src/lib/server/own-trouble.ts): left out where nothing notes that, and while it may pass by itself. */
  server?: "well" | "look";
  /** The programs that work for the app (src/lib/server/workers.ts); `answers`: null until it has looked. */
  workers?: Record<string, { on: "here" | "second"; answers: boolean | null }>;
}

async function health(f: Fetch): Promise<Health> {
  const res = await f(`${APP}/api/health`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`the app's server answered ${res.status}`);
  return (await res.json()) as Health;
}

/** The app counts as up without its database (radar and warnings don't need one), so that is a check of its own. */
async function database(f: Fetch): Promise<Check> {
  const name = "Database (sign-in, spotter posts, profiles)";
  const ask = async () => (await health(f)).database;
  let state = await ask();
  // The server looks at its database after answering, and gives up on it after 10 seconds.
  for (let i = 0; i < 4 && state === "checking"; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    state = await ask();
  }
  if (state === "down") {
    return { name, level: "problem", detail: "The app's server can't use its database. Sign-in, spotter posts and profiles don't work; radar and warnings do. DATABASE_URL or DATABASE_AUTH_TOKEN may be wrong, or the database itself is down." };
  }
  if (state === "checking") return { name, level: "warn", detail: "The app's server didn't say whether its database works." };
  return state === "up" ? { name, level: "ok", detail: "Works." } : { name, level: "skip", detail: "The app's server has no database to report on." };
}

/** What the app's server says of itself, and what to do about it. */
export function serverChecks({ clock, server, workers = {} }: Health): Check[] {
  const off = typeof clock === "object" ? clock.offBySeconds : 0;
  const second = Object.entries(workers).filter(([, w]) => w.on === "second");
  const silent = second.filter(([, w]) => w.answers === false).map(([name]) => name);
  const unknown = second.some(([, w]) => w.answers === null);
  return [
    off
      ? { name: "The server's clock", level: "problem", detail: `It's ${Math.abs(off)} seconds ${off > 0 ? "fast" : "slow"}. The app corrects for it; put it right on the app's server with: sudo timedatectl set-ntp true` }
      : clock === "right"
        ? { name: "The server's clock", level: "ok", detail: "Right." }
        : { name: "The server's clock", level: "skip", detail: "The app's server doesn't know yet." },
    server === "look"
      ? { name: "The server itself", level: "problem", detail: "It's short of memory or disk space, or updates of the app fail; the app goes on running. Which of them, on the app's server: cat /var/lib/stormcentral/trouble/status" }
      : server === "well"
        ? { name: "The server itself", level: "ok", detail: "Memory, disk and updates are fine." }
        : { name: "The server itself", level: "skip", detail: "Nothing that needs a look is known." },
    silent.length
      ? { name: "The second server", level: "problem", detail: `Nothing comes from there (${silent.join(", ")}), so the app does without it; the app itself is well. Look up why on the app's server with: sudo stormcentral-line` }
      : !second.length
        ? { name: "The second server", level: "skip", detail: "Nothing runs there." }
        : unknown
          ? { name: "The second server", level: "warn", detail: "The app's server didn't say whether it answers." }
          : { name: "The second server", level: "ok", detail: "It answers." },
  ];
}

async function server(f: Fetch): Promise<Check[]> {
  let says = await health(f);
  // It looks at them after answering, for 3 seconds at most.
  for (let i = 0; i < 2 && Object.values(says.workers ?? {}).some((w) => w.on === "second" && w.answers === null); i++) {
    await new Promise((r) => setTimeout(r, 5000));
    says = await health(f);
  }
  return serverChecks(says);
}

/** The warnings that closed phones are woken for. */
export function pushCheck(push: PushState | undefined): Check {
  const name = "Warnings for closed phones";
  if (!push || push.state === "off") return { name, level: "skip", detail: "Not switched on." };
  const speed = push.delay ? ` ${push.delay.count} new warnings in the last day, half of them seen within ${push.delay.half} seconds, 9 of 10 within ${push.delay.most}.` : "";
  if (push.state === "late") return { name, level: "problem", detail: `The app's server last heard from the National Weather Service ${push.age == null ? "before it started" : `${push.age} seconds ago`}.` };
  if (push.state === "failing") return { name, level: "problem", detail: `The push service refuses more messages than it takes. The PUSH_ keys on the server may be wrong.${speed}` };
  if (push.missed) return { name, level: "problem", detail: `The watcher missed ${push.missed} in the last day, and found them minutes later in the full list.${speed}` };
  const { now, most } = push.phones ?? {};
  // Either there are more phones than expected, or somebody made some up.
  if (now != null && now >= most!) return { name, level: "warn", detail: `All ${most} places for phones are taken, so no other phone can register (PUSH_MAX_PHONES on the server).${speed}` };
  return { name, level: "ok", detail: `${push.state === "recording" ? "Only noted for now, not sent." : now == null ? "Works." : `Works, for ${now} of at most ${most} phones.`}${speed}` };
}

/** Sign-in codes, links for a new password and notes to an account's owner. */
export function mailCheck(mail: Health["mail"]): Check {
  const name = "The app's mails";
  if (mail === "refused") return { name, level: "problem", detail: "The app's mailbox refuses its mails, so sign-in codes and links for a new password may not arrive; passwords still work. Look up why on the app's server with: sudo journalctl -u stormcentral-app -g 'not sent'. If it refuses the login, make a new app password for the mailbox, put it into SMTP_URL in /etc/stormcentral/app.env and run: sudo systemctl restart stormcentral-app" };
  return mail === "sending" ? { name, level: "ok", detail: "The last one went out." } : { name, level: "skip", detail: "The app's server doesn't know yet: none has gone out since it started, or it has no mailbox." };
}

/** Nightly, so by then three have failed or didn't run. */
export const BACKUP_DAYS = 3;
/** `BACKUP_SET`: whether the backup's secrets are there. While they aren't it's told every day, but isn't a failed run a day. */
async function backups(env: Record<string, string | undefined>, f: Fetch, now: number): Promise<Check> {
  const name = "Database backup";
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPOSITORY) return { name, level: "skip", detail: "Not running in GitHub Actions." };
  if (env.BACKUP_SET !== "true") return { name, level: "warn", detail: "NOT BACKED UP: the secrets DATABASE_URL and BACKUP_PASSPHRASE aren't both set, so no backup is made." };
  const res = await f(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/actions/artifacts?name=database-backup&per_page=10`, {
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) return { name, level: "warn", detail: `GitHub didn't say which backups there are (${res.status}).` };
  const { artifacts = [] } = (await res.json()) as { artifacts?: { created_at: string; expired: boolean }[] };
  const newest = Math.max(...artifacts.filter((a) => !a.expired).map((a) => Date.parse(a.created_at)));
  if (!Number.isFinite(newest)) return { name, level: "problem", detail: "There is no backup of the database. Why: the runs of the Database backup workflow." };
  const age = now - newest;
  return age > BACKUP_DAYS * DAY
    ? { name, level: "problem", detail: `No backup for ${Math.floor(age / DAY)} days. Why: the runs of the Database backup workflow.` }
    : { name, level: "ok", detail: `The newest is ${Math.round(age / 3_600_000)} hours old.` };
}

async function workflows(env: Record<string, string | undefined>, f: Fetch, now: number): Promise<Check> {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPOSITORY) return { name: "Posting workflows (last 24 h)", level: "skip", detail: "Not running in GitHub Actions." };
  const since = new Date(now - DAY).toISOString();
  /** A workflow's runs, the newest first; null when GitHub doesn't say. */
  const runs = async (w: string, q: string) => {
    const res = await f(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/actions/workflows/${w}/runs?${q}`, {
      headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(20_000),
    });
    return res.ok ? ((await res.json()) as { total_count?: number; workflow_runs?: { created_at: string; conclusion: string | null }[] }) : null;
  };
  const failed: Record<string, Failures> = {};
  for (const w of WATCHED) {
    const bad = await runs(w, `status=failure&per_page=100&created=>${since}`);
    if (!bad) return { name: "Posting workflows (last 24 h)", level: "warn", detail: `GitHub didn't say how ${w} went.` };
    const n = bad.total_count ?? 0;
    failed[w] = { n, last: bad.workflow_runs?.[0]?.created_at, works: !!n && (await runs(w, "status=completed&per_page=1"))?.workflow_runs?.[0]?.conclusion === "success" };
  }
  return failuresCheck(failed, now);
}

/** Breaking news' own look at the warnings, with everything that's out, so that a quiet day tells as much. */
export async function breakingNews(look = findEvents): Promise<Check> {
  const name = "Breaking news sees the warnings";
  const found: Trouble[] = [];
  // Each source gets three tries (source.ts).
  const events = await look({ env: {} }, Date.now(), { everything: true, trouble: (t) => found.push(t) }).catch((err: unknown) => {
    found.push({ what: `the warnings: ${err instanceof Error ? err.message : err}`, changed: true, needed: true });
    return [];
  });
  if (!found.length) return { name, level: "ok", detail: events.length ? `Works; right now: ${events.map((e) => e.key).join(", ")}.` : "Works; nothing qualifies right now." };
  return { name, level: found.some((t) => t.changed || t.needed) ? "problem" : "warn", detail: `It can't see ${found.map((t) => t.what).join("; ")}.${found.some((t) => t.changed) ? " The format may have changed (shorts/kinds/breaking.ts)." : ""}` };
}

const ICON: Record<Level, string> = { ok: "✅", warn: "⚠️", problem: "❌", skip: "➖" };

export function report(checks: Check[]): string {
  const problems = checks.filter((c) => c.level === "problem").length;
  return [
    problems ? `## ${problems} problem${problems === 1 ? "" : "s"} need${problems === 1 ? "s" : ""} attention` : "## All good",
    "",
    "| | Check | Detail |",
    "|---|---|---|",
    ...checks.map((c) => `| ${ICON[c.level]} | ${c.name} | ${c.detail.replace(/\|/g, "/")} |`),
  ].join("\n");
}

export async function runChecks(env: Record<string, string | undefined> = process.env, f: Fetch = fetch, now = Date.now()): Promise<Check[]> {
  // One check failing to run is reported, not fatal to the rest.
  const safe = async (name: string, p: Promise<Check | Check[]>): Promise<Check[]> => {
    try {
      const r = await p;
      return Array.isArray(r) ? r : [r];
    } catch (err) {
      return [{ name, level: "warn", detail: `Couldn't check: ${err instanceof Error ? err.message : err}` }];
    }
  };
  return (
    await Promise.all([
      safe("YouTube", youtube(env, f, now)),
      safe("Anthropic API key", anthropicKey(env, f)),
      safe("Sites", sites(f)),
      safe("Code pages of the website", codePages(f)),
      safe("Database", database(f)),
      safe("Warnings for closed phones", health(f).then((h) => pushCheck(h.push))),
      safe("The app's mails", health(f).then((h) => mailCheck(h.mail))),
      safe("The app's server", server(f)),
      safe("Database backup", backups(env, f, now)),
      safe("Posting workflows", workflows(env, f, now)),
    ])
  ).flat();
}

/** The checks, up to three times while they find a problem: one that's gone minutes later (a restart, a lost answer) needs nobody. */
export async function settled(run: () => Promise<Check[]> = runChecks, waits: readonly number[] = [60_000, 120_000]): Promise<Check[]> {
  const seen = new Map<string, string>();
  for (let i = 0; ; i++) {
    const checks = await run();
    const problems = checks.filter((c) => c.level === "problem");
    if (!problems.length || waits[i] === undefined) return checks.map((c) => (c.level !== "problem" && seen.has(c.name) ? { ...c, level: "warn", detail: `${c.detail} Minutes before: ${seen.get(c.name)}` } : c));
    for (const c of problems) seen.set(c.name, c.detail);
    console.log(`Looking again in ${waits[i]! / 1000} seconds: ${problems.map((c) => c.name).join(", ")}.`);
    await new Promise((r) => setTimeout(r, waits[i]));
  }
}

async function main() {
  const checks = await settled(async () => (await Promise.all([runChecks(), breakingNews().then((c) => [c])])).flat());
  const md = report(checks);
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`);
  for (const c of checks.filter((x) => x.level === "problem")) console.log(`::error title=${c.name}::${c.detail}`);
  if (checks.some((c) => c.level === "problem")) process.exit(1);
}

if (process.argv[1]?.endsWith("health.mjs")) main();
