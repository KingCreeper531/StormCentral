import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
type Asked = { source: string; now: number; dir: string | null; kept?: true };
const asked: (Asked & { answer: (a: unknown) => void; fail: (e: Error) => void })[] = [];
vi.mock("./helper", () => ({ keptHelper: () => ({ ask: (q: Asked) => new Promise((answer, fail) => asked.push({ ...q, answer, fail })), stop() {} }) }));
import type { WorldMapNow, WorldPlaceNow } from "../../world/answers";
import { sourceOf } from "../../world/sources";
import { answered, type Answered } from "./answered";
import { gather, newMemory } from "./gather";

const NOW = Date.parse("2026-12-28T20:30:00Z");
const fixture = readFileSync(path.join(import.meta.dirname, "../../world/fixtures/no-blowing-snow.xml"));
const rss = Buffer.from(`<rss version="2.0"><channel><item><link>https://api.met.no/a</link></item></channel></rss>`);
const norway = async (now = NOW) => answered("no", await gather(sourceOf("no")!, newMemory(), now, async (url) => ({ body: url.endsWith("/a") ? fixture : rss, tag: null })));

beforeEach(() => {
  vi.resetModules();
  delete (globalThis as { __stormcentralWorld?: unknown }).__stormcentralWorld;
  asked.length = 0;
  vi.stubEnv("KEEP_DIR", mkdtempSync(path.join(tmpdir(), "restart-")));
  vi.useFakeTimers({ now: NOW, toFake: ["setTimeout", "clearTimeout", "Date"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

/** Answers for what is kept, as the helper would; the sources themselves say nothing yet. */
async function restart(kept: Record<string, Answered>) {
  const { GET } = await import("@/app/api/world-warnings/route");
  const get = async <T,>(query = "") => {
    const res = GET(new Request(`http://localhost/api/world-warnings${query}`));
    for (let i = 0; i < 60; i++) {
      for (const q of asked) if (q.kept) q.answer(kept[q.source] ?? { source: q.source, failed: "none kept" });
      await new Promise((r) => setImmediate(r));
      await vi.advanceTimersByTimeAsync(200);
    }
    return { good: (await res).headers.get("Cache-Control"), body: (await (await res).json()) as T };
  };
  return get;
}
const no = (m: WorldMapNow) => m.sources.find((s) => s.id === "no")!;

it("after a restart the last list stands with its age, as an old one, until its source has answered", async () => {
  const l = await norway(NOW - 60_000);
  const get = await restart({ no: l });
  const first = await get<WorldMapNow>();
  expect(no(first.body)).toMatchObject({ tells: { is: "old", asOf: NOW - 60_000, looking: true }, count: 1 });
  expect(no(first.body).pack).toBeTruthy();
  expect(first.good).toContain("max-age=5");
  // What was kept comes first, of every country, and then the sources are asked as ever.
  const firstReal = asked.findIndex((q) => !q.kept);
  expect(asked.slice(0, firstReal).every((q) => q.kept)).toBe(true);
  expect(asked.slice(firstReal).some((q) => q.kept)).toBe(false);
  // In the Jotunheimen, where it holds, and in Tromsø, where it doesn't: never "none".
  const [lon, lat] = [(l.box![0] + l.box![2]) / 2, (l.box![1] + l.box![3]) / 2];
  const far = (await get<WorldPlaceNow>("?lat=69.65&lon=18.96")).body;
  expect([far.empty, far.warnings.length, far.sources[0]!.tells.is]).toEqual([false, 0, "old"]);
  expect((await get<WorldPlaceNow>(`?lat=${lat}&lon=${lon}`)).body.empty).toBe(false);
  expect((await get<{ words: unknown[] }>(`?words=${encodeURIComponent(l.warnings[0]!.id)}`)).body.words).toHaveLength(2);

  for (let i = 0; i < 40 && !asked.some((q) => q.source === "no" && !q.kept); i++) {
    asked.filter((q) => !q.kept).at(-1)!.answer({ source: asked.at(-1)!.source, failed: "refused" });
    await vi.advanceTimersByTimeAsync(1_100);
  }
  asked.find((q) => q.source === "no" && !q.kept)!.answer(await norway(Date.now()));
  await vi.advanceTimersByTimeAsync(6_000);
  expect(no((await get<WorldMapNow>()).body).tells).toMatchObject({ is: "whole" });
});

it("one whose source refuses keeps its list, with the time it had, and what has ended in it is gone", async () => {
  const l = await norway(NOW - 60_000);
  const ended = { ...l, warnings: [{ ...l.warnings[0]!, ends: new Date(NOW - 1).toISOString() }] };
  const get = await restart({ no: ended });
  const { body } = await get<WorldMapNow>();
  expect(no(body)).toMatchObject({ tells: { is: "old" }, count: 0, warnings: [] });
  asked.find((q) => !q.kept)!.answer({ source: asked.find((q) => !q.kept)!.source, failed: "refused" });
  await vi.advanceTimersByTimeAsync(4 * 60_000);
  expect(no((await get<WorldMapNow>()).body).tells).toEqual({ is: "old", asOf: NOW - 60_000 });
});

it("a helper that breaks over the file holds nothing up: the sources are asked, as without one", async () => {
  const { mapNow } = await import("./answer");
  void mapNow();
  await vi.waitFor(() => expect(asked).toHaveLength(1));
  asked[0]!.fail(new Error("ended (SIGABRT)"));
  await vi.waitFor(() => expect(asked).toHaveLength(2));
  expect(asked[1]!.kept).toBeUndefined();
});

it("without a place to keep them, as at home, nothing is looked for or written", async () => {
  vi.stubEnv("KEEP_DIR", "");
  const { mapNow } = await import("./answer");
  void mapNow();
  await vi.advanceTimersByTimeAsync(10);
  expect(asked[0]).toMatchObject({ dir: null });
  expect(asked[0]!.kept).toBeUndefined();
});
