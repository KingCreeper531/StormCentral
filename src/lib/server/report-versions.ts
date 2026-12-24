import "server-only";
import { createHash } from "node:crypto";
import type { StormReportsResponse } from "../feeds/storm-reports";
import type { ReportChanges } from "../report-changes";

/** The lists of the last half hour: a page that slept longer gets the whole list again. */
const KEEP = 15;

/** What a version held: each report's id, and a short hash of what it said. */
type Held = Map<string, string>;

const hash = (s: string) => createHash("sha1").update(s).digest("base64url").slice(0, 16);

/** Remembers the newest versions of a list of storm reports, and says what's new since each. Only hashes: a list is a megabyte. */
export class ReportVersions {
  private readonly held = new Map<string, Held>();
  private readonly whole = new WeakMap<object, StormReportsResponse & { version: string }>();
  /** Answers already made, so that they're written and compressed once for everybody (server/respond). */
  private readonly made = new WeakMap<object, Map<string, ReportChanges>>();

  /** The list with its version, which the page names when it asks again. */
  named(list: StormReportsResponse): StormReportsResponse & { version: string } {
    const known = this.whole.get(list);
    if (known) return known;
    const now: Held = new Map(list.reports.map((r) => [r.id, hash(JSON.stringify(r))]));
    const version = hash([list.hours, ...now].join());
    this.held.delete(version);
    this.held.set(version, now);
    for (const old of this.held.keys()) {
      if (this.held.size <= KEEP) break;
      this.held.delete(old);
    }
    const out = { ...list, version };
    this.whole.set(list, out);
    return out;
  }

  /** What's new since version `have`; the whole list when that isn't known (any more), or when most of it is new. */
  since(list: StormReportsResponse, have: string | null): StormReportsResponse | ReportChanges {
    const whole = this.named(list);
    const before = have ? this.held.get(have) : undefined;
    const now = this.held.get(whole.version);
    if (!have || !before || !now) return whole;
    let made = this.made.get(list);
    if (!made) this.made.set(list, (made = new Map()));
    const known = made.get(have);
    if (known) return known;
    const changed = list.reports.filter((r) => before.get(r.id) !== now.get(r.id));
    if (changed.length > list.reports.length / 2) return whole;
    const gone = [...before.keys()].filter((id) => !now.has(id));
    const out: ReportChanges = { since: have, version: whole.version, hours: list.hours, updated: list.updated, changed, gone, count: list.reports.length };
    made.set(have, out);
    return out;
  }
}
