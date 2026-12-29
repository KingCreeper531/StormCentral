import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Nobody is asked from here.
vi.mock("./helper", () => ({ keptHelper: () => ({ ask: () => new Promise(() => {}), stop() {} }) }));
import { GET } from "@/app/api/world-warnings/route";
import { cachedJsonResponse } from "../respond";
import type { WorldWarning } from "../../world/types";
import { placeNow } from "./answer";
import { put } from "./keep";

/** Steps of an answer that has to be fetched first. */
const STEPS = 40;
/** With everything at its limits. Of this process's own work, not by the clock: on a busy computer that one counts what others do. */
const US_WAITS_MS = 250;
const worked = () => {
  const { user, system } = process.cpuUsage();
  return (user + system) / 1000;
};

/**
 * The longest wait of a round, by the best of three: the computer clearing its memory at a bad moment lengthens one wait of
 * one round, a fault some wait of every round. Never by the second longest of a round: two hundred places in one go make a single wait.
 */
async function longestWait(round: () => Promise<number>): Promise<number> {
  let best = Infinity;
  for (let i = 0; i < 3 && best >= US_WAITS_MS; i++) best = Math.min(best, await round());
  return best;
}

const OUTLINES = 15;
function largest() {
  // As much as is ever kept of a source (gather.ts): 600,000 corners, all of it over all of the places.
  const [outlines, corners] = [OUTLINES, 40_000];
  const ring = (i: number) => Float32Array.from({ length: corners * 2 }, (_, n) => {
    const turn = (2 * Math.PI * (n >> 1)) / (corners - 1);
    return n % 2 ? 51 + (3 + i / 100) * Math.sin(turn) : 10 + (4 + i / 100) * Math.cos(turn);
  });
  const now = Date.now();
  const warnings = Array.from({ length: outlines }, (_, i): WorldWarning => ({
    id: `de:${i}`, source: "de", danger: "wind", level: null, severity: "Minor", urgency: "Immediate", certainty: "Likely", asks: [], sent: new Date(now).toISOString(), begins: null, ends: null, where: [], area: { by: "drawn", geometry: null as never }, names: { de: "WINDBÖEN" }, url: null,
  }));
  put("de", { source: "de", read: { readAt: now, madeAt: null, unread: 0, undrawn: 0, newestAt: now }, warnings, box: [5, 47, 15, 55], pack: new Uint8Array(1), exact: Object.fromEntries(warnings.map((w, i) => [w.id, [[ring(i)]]])), boxes: Object.fromEntries(warnings.map((w) => [w.id, [5, 47, 15, 55]])), words: {} });
}
const askAll = () => Promise.all(Array.from({ length: 200 }, (_, i) => GET(new Request(`http://x/api/world-warnings?lat=${50 + (i % 20) / 10}&lon=${9 + i / 100}`))));

it("however many ask about places abroad at once, under the largest outlines there can be, a US warning doesn't wait", async () => {
  largest();
  const us = { alerts: [{ event: "Tornado Warning" }] };
  const round = async () => {
    let asking = true;
    const places = askAll().finally(() => (asking = false));
    let [asks, longest] = [0, 0];
    while (asking) {
      const asked = worked();
      // As a question from outside comes in: behind whatever the app is at.
      await new Promise((r) => setImmediate(r));
      await cachedJsonResponse(new Request("http://x/api/alerts"), us, 15).json();
      asks++;
      longest = Math.max(longest, worked() - asked);
    }
    const answers = await Promise.all((await places).map((r) => r.json()));
    expect(answers.every((a) => a.warnings.length === OUTLINES && a.warnings.every((w: { near?: true }) => !w.near))).toBe(true);
    // It came in between all the time, not once at the end.
    expect(asks).toBeGreaterThan(200);
    return longest;
  };
  expect(await longestWait(round)).toBeLessThan(US_WAITS_MS);
}, 120_000);

it("nor at each of its steps, when it has to be fetched first", async () => {
  largest();
  const round = async () => {
    let asking = true;
    const places = askAll().finally(() => (asking = false));
    let longest = 0;
    while (asking) {
      const began = worked();
      for (let i = 0; i < STEPS; i++) await new Promise((r) => setTimeout(r, 1));
      longest = Math.max(longest, worked() - began);
    }
    await places;
    return longest;
  };
  expect(await longestWait(round)).toBeLessThan(US_WAITS_MS);
}, 120_000);

/** Counts the rests from now on. */
function setTimeoutSpy() {
  const spy = vi.spyOn(globalThis, "setTimeout");
  return () => {
    const n = spy.mock.calls.length;
    spy.mockRestore();
    return n;
  };
}

it("and whoever has gone makes nobody else wait", async () => {
  largest();
  await placeNow({ lat: 51, lon: 10 });
  const gone = new AbortController();
  const left = Promise.allSettled(Array.from({ length: 200 }, () => placeNow({ lat: 51, lon: 10 }, gone.signal)));
  gone.abort();
  const rests = setTimeoutSpy();
  await placeNow({ lat: 51, lon: 10 });
  const n = rests();
  expect((await left).every((r) => r.status === "rejected")).toBe(true);
  // A rest after the first, one after its country and one after its answer: not two hundred.
  expect(n).toBeLessThan(10);
}, 60_000);
