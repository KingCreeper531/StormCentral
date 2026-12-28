import type { LoadState } from "./alerts";
import type { WeatherAlert } from "./api/types";
import type { HazardsResponse } from "./feeds/hazards";

/**
 * Several answers as one. A class, because React Query goes over plain objects point by point to see whether they
 * changed, on every step of every request: with the whole country's shapes in it that held the page up while it opened.
 */
class JoinedHazards implements HazardsResponse {
  readonly alerts: WeatherAlert[];
  readonly updated: string;
  readonly failed: HazardsResponse["failed"];
  readonly missing: string[];
  readonly kept: NonNullable<HazardsResponse["kept"]>;
  constructor(readonly answers: readonly HazardsResponse[]) {
    this.alerts = answers.flatMap((d) => d.alerts).sort((a, b) => b.rank - a.rank);
    this.updated = answers.map((d) => d.updated).sort()[0]!;
    this.failed = answers.flatMap((d) => d.failed);
    this.missing = answers.flatMap((d) => d.missing ?? []);
    this.kept = Object.assign({}, ...answers.map((d) => d.kept));
  }
}
/** The last answer put together, by its first part: the same parts are the same answer. */
const joined = new WeakMap<HazardsResponse, JoinedHazards>();
function join(answers: readonly HazardsResponse[]): HazardsResponse | undefined {
  const [first] = answers;
  if (!first) return undefined;
  const last = joined.get(first);
  if (last && last.answers.length === answers.length && last.answers.every((d, i) => d === answers[i])) return last;
  const next = new JoinedHazards(answers);
  joined.set(first, next);
  return next;
}

/** The hazard map's sources, each loaded on its own, as one answer: whatever is here so far, and the state of each. */
export function joinHazards(sources: readonly (LoadState & { data?: HazardsResponse })[]) {
  const here = sources.filter((q) => q.data);
  return {
    data: join(here.map((q) => q.data!)),
    /** When the oldest of them was loaded. */
    dataUpdatedAt: here.length ? Math.min(...here.map((q) => q.dataUpdatedAt)) : 0,
    /** Whether one of them has no answer at all yet, good or bad. */
    waiting: here.length < sources.length || here.some((q) => q.data!.part),
    sources: sources.map((q): LoadState => ({ data: !!q.data, error: q.error, errorUpdateCount: q.errorUpdateCount, failureCount: q.failureCount, fetchStatus: q.fetchStatus, dataUpdatedAt: q.dataUpdatedAt })),
  };
}
