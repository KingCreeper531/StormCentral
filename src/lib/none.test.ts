import { afterEach, expect, it } from "vitest";
import { setClock } from "./feeds/true-time";
import { NONE_MS, searchState, tellsNone, whyNone } from "./none";

const NOW = Date.UTC(2026, 11, 25, 4);
const MIN = 60_000;
const answer = (min: number, more: object = {}) => ({ data: { cells: [] }, dataUpdatedAt: NOW - min * MIN, ...more });

afterEach(() => setClock(0, false));

it("only a recent answer to this very question says that there's nothing", () => {
  const says = (q: Parameters<typeof tellsNone>[0]) => tellsNone(q, NOW, NONE_MS.cells);
  expect(says(answer(9))).toBe(true);
  expect(says(answer(11))).toBe(false);
  // Never asked, or waiting for a connection.
  expect(says({ data: undefined, dataUpdatedAt: 0 })).toBe(false);
  // The last question's, until this one is answered.
  expect(says(answer(0, { isPlaceholderData: true }))).toBe(false);
  // Our server's last one from before the source failed.
  expect(says(answer(0, { data: { updated: new Date(NOW - 12 * MIN).toISOString() } }))).toBe(false);
  // A past day's doesn't get old.
  expect(tellsNone(answer(600), NOW)).toBe(true);
});

it("goes by the right time on a device whose clock is wrong", () => {
  setClock(-120 * MIN, true);
  expect(tellsNone({ data: [], dataUpdatedAt: NOW + 119 * MIN }, NOW, NONE_MS.cells)).toBe(true);
  expect(tellsNone({ data: [], dataUpdatedAt: NOW + 100 * MIN }, NOW, NONE_MS.cells)).toBe(false);
});

it("a search box finds no place only when everybody who was asked has answered", () => {
  const q = (o: object) => ({ isError: false, isPending: false, fetchStatus: "idle", ...o });
  const [none, one] = [q({ data: [] }), q({ data: [1] })];
  const [paused, failed, off] = [q({ isPending: true, fetchStatus: "paused" }), q({ isError: true }), q({ isPending: true })];
  expect([[none], [none, none], [none, off], [none, one], [failed, one], [none, failed], [paused], [one, paused]].map(searchState)).toEqual(["none", "none", "none", "found", "found", "failed", "waits", "waits"]);
});

it("a source that refuses is told as one also while it's asked again, not as loading", () => {
  const q = (o: object) => ({ data: undefined, error: null, errorUpdateCount: 0, failureCount: 0, failureReason: null, ...o });
  const refused = new Error("502");
  expect(whyNone(q({}))).toBeNull();
  // One failed try is tried again quietly.
  expect(whyNone(q({ failureCount: 1, failureReason: refused }))).toBeNull();
  expect(whyNone(q({ failureCount: 2, failureReason: refused }))).toBe(refused);
  expect(whyNone(q({ error: refused, errorUpdateCount: 1 }))).toBe(refused);
  expect(whyNone(q({ errorUpdateCount: 1 }))).toBeInstanceOf(Error);
  // With an answer from before there's something to show.
  expect(whyNone(q({ data: [], errorUpdateCount: 1 }))).toBeNull();
});
