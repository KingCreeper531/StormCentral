import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const asked: { source: string; answer: (failed: string) => void }[] = [];
vi.mock("./helper", () => ({ keptHelper: () => ({ ask: ({ source }: { source: string }) => new Promise((r) => asked.push({ source, answer: (failed) => r({ source, failed }) })), stop() {} }) }));
import { GET } from "@/app/api/world-warnings/route";
import type { WorldMapNow } from "../../world/answers";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const look = async () => {
  const res = GET(new Request("http://localhost/api/world-warnings"));
  await vi.advanceTimersByTimeAsync(6_000);
  const { sources } = (await (await res).json()) as WorldMapNow;
  return { is: Object.fromEntries(sources.map((s) => [s.id, s.tells.is])), good: (await res).headers.get("Cache-Control") };
};

it("in the server's first minute it is looking, and says it can't get a country's only after a refusal or the whole wait", async () => {
  const first = await look();
  expect(new Set(Object.values(first.is))).toEqual(new Set(["looking"]));
  expect(first.good).toContain("max-age=5");
  asked[0]!.answer("refused");
  await vi.advanceTimersByTimeAsync(2_000);
  const second = await look();
  expect(second.is[asked[0]!.source]).toBe("silent");
  expect(second.is[asked[1]!.source]).toBe("looking");
  await vi.advanceTimersByTimeAsync(3 * 60_000);
  const last = await look();
  expect(new Set(Object.values(last.is))).toEqual(new Set(["silent"]));
  expect(last.good).not.toContain("max-age=5,");
});
