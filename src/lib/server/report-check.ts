import "server-only";
import { and, eq, gt, gte, inArray, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { letThroughPrint } from "../automod/text";
import { getDb } from "../db/client";
import { posts, reportChecks, users, verifications } from "../db/schema";
import { haversineKm } from "../geo";
import { nearestSites } from "../radar/site-utils";
import {
  CHECKABLE,
  checkReport,
  clear,
  clearedByModerator,
  heldBack,
  isCleared,
  parseCheck,
  RECHECK_FOR_MS,
  settle,
  unclear,
  type CheckedReport,
  type EchoField,
  type Evidence,
  type ReportCheck,
} from "../report-check";
import { closeHolds, NEW_ACCOUNT_MS, sendToModerators } from "./automod";
import { mpingEnabled, sendPostToMping } from "./mping";
import { live, within, type Alerts, type Sources } from "./report-evidence";

/**
 * The info checker on the server: runs after a report is posted and again for a while as new scans come in
 * (lib/report-check has the rules, report-evidence where the data comes from). Nobody waits for it: it runs once the
 * answer is out, it is bounded, and when it fails a report simply has no label.
 */

const MIN = 60_000;
/** A report nothing backs up yet is looked at again this often. */
const EVERY_MS = 5 * MIN;
/** How often each server instance sees whether any is due: one small question to the database. */
const ROUND_MS = MIN;
/** At most this many at a time, newest first. */
const AT_ONCE = 40;
const SIDE_BY_SIDE = 4;
/** No new report is started on after this long. */
const BUDGET_MS = 25_000;

const COLUMNS = {
  id: posts.id,
  userId: posts.userId,
  body: posts.body,
  category: posts.category,
  lat: posts.lat,
  lon: posts.lon,
  at: posts.createdAt,
  hidden: posts.hidden,
  level: reportChecks.level,
  reasons: reportChecks.reasons,
  mping: reportChecks.mping,
};
interface Row {
  id: string;
  userId: string;
  body: string;
  category: string;
  lat: number;
  lon: number;
  at: number;
  hidden: number;
  level: string | null;
  reasons: string | null;
  mping: string | null;
}

/** The parts that are the same for every report, asked for once. */
type Shared = Pick<Evidence, "cells" | "officials"> & { warnings: Alerts | null };

const shared = async (from: Sources): Promise<Shared> => {
  const [cells, officials, warnings] = await Promise.all([within(from.cells, null), within(from.officials, null), within(from.warnings, null)]);
  return { cells, officials, warnings };
};

/** Not suspended, and at least this old: a throwaway account's word backs nothing up. The feed asks the same (confirmedSql in community-repo). */
const settled = (at: number, age = NEW_ACCOUNT_MS) => and(lte(users.createdAt, at - age), or(isNull(users.suspendedUntil), lte(users.suspendedUntil, at)));

const WEEK_MS = 7 * 24 * 60 * MIN;
/** Whose own report can back up another's: here for a week, or once right by the NWS's word. Accounts made the day before for it aren't. */
const known = (at: number) =>
  or(settled(at, WEEK_MS), and(settled(at), sql`EXISTS (SELECT 1 FROM posts np WHERE np.user_id = ${users.id} AND np.nws_confirmed_at IS NOT NULL)`));

/** Reports of the same kind close by from other people who have been here a while, one each; not ones held back themselves. */
async function othersNear(r: Row): Promise<Evidence["people"]> {
  const db = await getDb();
  const dLat = 25 / 111;
  const dLon = dLat / Math.max(0.1, Math.cos((r.lat * Math.PI) / 180));
  const rows = await db
    .select({ userId: posts.userId, lat: posts.lat, lon: posts.lon, at: posts.createdAt, level: reportChecks.level, reasons: reportChecks.reasons })
    .from(posts)
    .innerJoin(users, eq(posts.userId, users.id))
    .leftJoin(reportChecks, eq(reportChecks.postId, posts.id))
    .where(
      and(
        eq(posts.category, r.category),
        ne(posts.userId, r.userId),
        eq(posts.hidden, 0),
        gte(posts.createdAt, r.at - 45 * MIN),
        lte(posts.createdAt, r.at + 45 * MIN),
        gte(posts.lat, r.lat - dLat),
        lte(posts.lat, r.lat + dLat),
        gte(posts.lon, r.lon - dLon),
        lte(posts.lon, r.lon + dLon),
        known(r.at),
      ),
    )
    .limit(50);
  const nearest = new Map<string, (typeof rows)[number]>();
  for (const p of rows) {
    const check = parseCheck(p.level, p.reasons);
    if (check && heldBack(check)) continue;
    const had = nearest.get(p.userId);
    if (!had || haversineKm(r, p) < haversineKm(r, had)) nearest.set(p.userId, p);
  }
  return [...nearest.values()].map(({ lat, lon, at }) => ({ lat, lon, at }));
}

/** Whether somebody (not its writer, not a new account) pressed "I can confirm this". */
async function confirmedBySomebody(postId: string): Promise<boolean> {
  const db = await getDb();
  const [row] = await db
    .select({ n: sql<number>`COUNT(*)` })
    .from(verifications)
    .innerJoin(users, eq(verifications.userId, users.id))
    .where(and(eq(verifications.postId, postId), settled(Date.now())));
  return Number(row?.n ?? 0) > 0;
}

async function look(r: Row, common: Shared, from: Sources, now: number): Promise<ReportCheck | null> {
  const at: CheckedReport = { category: r.category, lat: r.lat, lon: r.lon, at: r.at, body: r.body };
  const county = r.category === "snow" || r.category === "wind" || r.category === "flooding" || r.category === "rain";
  const [echo, pointAlerts, lightningKm, stations, people] = await Promise.all([
    within(() => from.echo(at, r.at), null),
    county ? within(() => from.warningsAt(at), null) : null,
    // The lightning picture only knows the last 15 minutes.
    r.category === "lightning" && now - r.at < 15 * MIN ? within<number | null, undefined>(() => from.lightning(at), undefined) : undefined,
    r.category === "snow" || r.category === "wind" ? within(() => from.stations(at), null) : null,
    othersNear(r),
  ]);
  const [near, second] = nearestSites(at, 2);
  const evidence: Evidence = {
    cells: common.cells,
    officials: common.officials,
    alerts: common.warnings && [...common.warnings, ...(pointAlerts ?? [])],
    echo,
    // As if the hours before were as empty as now, to find out whether they matter.
    earlier: echo ? [echo] : null,
    lightningKm,
    stations,
    people,
    radarKm: [near?.distanceKm ?? Infinity, second?.distanceKm ?? Infinity],
  };
  const found = checkReport(at, evidence);
  if (r.category === "snow") {
    if (found?.level === "fits") return found;
    const spot = await within(() => from.spot(at, r.at), null);
    return spot ? checkReport(at, { ...evidence, spot }) : found;
  }
  if (!found || !heldBack(found)) return found;
  const before = await Promise.all([60, 120].map((m) => within(() => from.echo(at, r.at - m * MIN), null)));
  const earlier = before.every(Boolean) ? (before as EchoField[]) : null;
  return checkReport(at, { ...evidence, earlier });
}

/** Keeps what was found and does what follows from it. */
async function keep(r: Row, found: ReportCheck, mping: string | null) {
  const db = await getDb();
  const before = parseCheck(r.level, r.reasons);
  let now = settle(before, found);
  if (heldBack(now) || (isCleared(now) && !clearedByModerator(now))) now = (await confirmedBySomebody(r.id)) ? clear(now) : unclear(now);
  const waiting = mping ?? r.mping;
  const held = heldBack(now);
  const row = { level: now.level, reasons: JSON.stringify(now.reasons), checkedAt: Date.now(), mping: held ? waiting : null };
  // Gone in the meantime: nothing to keep. What fitted stays, also when two instances look at once.
  const [still] = await db.select({ id: posts.id }).from(posts).where(eq(posts.id, r.id));
  if (!still) return;
  await db
    .insert(reportChecks)
    .values({ postId: r.id, ...row })
    .onConflictDoUpdate({ target: reportChecks.postId, set: row, setWhere: ne(reportChecks.level, "fits") });
  if (now.level === "misfit" && before?.level !== "misfit") await sendToModerators({ reason: "misfit", found: null, print: letThroughPrint(r.body) }, r.userId, "post", r.id);
  if (held) return;
  // Something showed up after all. A person's word alone leaves it with the moderators, who see who gave it.
  if (before && (before.level === "misfit" || isCleared(before)) && !isCleared(now)) await closeHolds("post", r.id, "fixed", "misfit");
  if (waiting && !r.hidden) await sendOn(r, waiting);
}

const sendOn = (r: Row, option: string) => sendPostToMping(r.id, { category: r.category, option, lat: r.lat, lon: r.lon, at: r.at });

/** For after() once a report is posted. `mping`: what its writer picked for mPING, sent on unless the report doesn't fit. */
export async function checkNewPost(id: string, { mping = null, from = live }: { mping?: string | null; from?: Sources } = {}): Promise<ReportCheck | null> {
  const option = mping && mpingEnabled() ? mping : null;
  let row: Row | undefined;
  let kept = false;
  try {
    const db = await getDb();
    [row] = await db.select(COLUMNS).from(posts).leftJoin(reportChecks, eq(reportChecks.postId, posts.id)).where(eq(posts.id, id));
    if (!row) return null;
    const found = CHECKABLE.has(row.category) ? await look(row, await shared(from), from, Date.now()) : null;
    if (found) {
      kept = true;
      await keep(row, found, option);
    }
    return found;
  } catch (err) {
    console.error("[report-check]", err instanceof Error ? err.message : err);
    return null;
  } finally {
    // Nothing to check, or the checker failed: mPING gets it as before.
    if (row && option && !kept) await sendOn(row, option);
  }
}

const checkedRow = async (postId: string) => {
  const db = await getDb();
  const [row] = await db.select(COLUMNS).from(posts).innerJoin(reportChecks, eq(reportChecks.postId, posts.id)).where(eq(posts.id, postId));
  return row && { row, check: parseCheck(row.level, row.reasons) };
};
/** Unless something else was found in the meantime. */
const replace = async (row: Row, now: ReportCheck) => {
  const db = await getDb();
  await db
    .update(reportChecks)
    .set({ level: now.level, reasons: JSON.stringify(now.reasons) })
    .where(and(eq(reportChecks.postId, row.id), eq(reportChecks.level, row.level!), eq(reportChecks.reasons, row.reasons!)));
};

/**
 * Somebody confirmed a report or took that back. While one person whose account isn't new stands by it, what doesn't fit
 * isn't held against it: people nearby are alerted, and the next look sends it on to mPING. It stays with the
 * moderators, and comes back to what it was when nobody stands by it any more.
 */
export async function confirmationsChanged(postId: string): Promise<void> {
  const found = await checkedRow(postId);
  if (!found?.check || clearedByModerator(found.check)) return;
  const now = (await confirmedBySomebody(postId)) ? clear(found.check) : unclear(found.check);
  if (now !== found.check) await replace(found.row, now);
}

/** A moderator let it through: that's for good. */
export async function clearForModerator(postId: string): Promise<void> {
  const found = await checkedRow(postId);
  if (!found?.check) return;
  const now = clear(found.check, "moderator");
  if (now === found.check) return;
  await replace(found.row, now);
  await closeHolds("post", postId, "kept", "misfit");
  if (!found.row.mping) return;
  const db = await getDb();
  await db.update(reportChecks).set({ mping: null }).where(eq(reportChecks.postId, postId));
  await sendOn(found.row, found.row.mping);
}

/** Looks again at what nothing backed up yet, while it is new enough for it to matter. Returns how many it looked at. */
export async function recheckReports({ now = Date.now(), from = live }: { now?: number; from?: Sources } = {}): Promise<number> {
  const db = await getDb();
  const rows: Row[] = await db
    .select(COLUMNS)
    .from(posts)
    .leftJoin(reportChecks, eq(reportChecks.postId, posts.id))
    .where(
      and(
        gt(posts.createdAt, now - RECHECK_FOR_MS),
        inArray(posts.category, [...CHECKABLE]),
        isNull(posts.nwsConfirmedAt),
        // One just posted is being looked at already.
        or(and(isNull(reportChecks.level), lt(posts.createdAt, now - 30_000)), and(ne(reportChecks.level, "fits"), lt(reportChecks.checkedAt, now - EVERY_MS + 15_000))),
      ),
    )
    .orderBy(sql`${posts.createdAt} DESC`)
    .limit(AT_ONCE);
  if (!rows.length) return 0;
  const common = await shared(from);
  const until = Date.now() + BUDGET_MS;
  let done = 0;
  const queue = [...rows];
  await Promise.all(
    Array.from({ length: Math.min(SIDE_BY_SIDE, queue.length) }, async () => {
      for (let r = queue.shift(); r && Date.now() < until; r = queue.shift()) {
        try {
          const found = await look(r, common, from, now);
          if (found) await keep(r, found, null);
          done++;
        } catch (err) {
          console.error("[report-check]", err instanceof Error ? err.message : err);
        }
      }
    }),
  );
  return done;
}

let lastRun = 0;
let running: Promise<number> | null = null;

/** recheckReports at most once a minute per server instance and never twice at once, for after() on the feed (as nws-sync does). */
export function maybeRecheckReports(): Promise<number> {
  const now = Date.now();
  if (running) return running;
  if (now - lastRun < ROUND_MS) return Promise.resolve(0);
  lastRun = now;
  running = recheckReports({ now })
    .catch((err: unknown) => {
      console.error("[report-check]", err instanceof Error ? err.message : err);
      return 0;
    })
    .finally(() => {
      running = null;
    });
  return running;
}
