import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** From the answer of a service's server to when it's asked again: the real reader and the real schedule, only without a process between them. */
vi.mock("server-only", () => ({}));
const fetched = vi.fn<(url: string) => Promise<Response>>();
vi.mock("../fetch-straight", () => ({ fetchStraight: (url: string) => fetched(url) }));
vi.mock("./helper", async () => {
  const { reader } = await import("./reader");
  return { keptHelper: () => ({ ask: reader(), stop() {} }) };
});
const NOW = Date.parse("2026-12-29T23:30:00Z");
const LIST = "https://api.vedur.is/cap/v1/capbroker/active/feed/met";
const west = readFileSync(path.join(import.meta.dirname, "../../world/fixtures/is-snowstorm-allclear.xml"), "utf8");
const list = `<rss><channel><item><link>https://api.vedur.is/west</link></item></channel></rss>`;

beforeEach(() => {
  vi.resetModules();
  delete (globalThis as { __stormcentralWorld?: unknown }).__stormcentralWorld;
  vi.stubEnv("KEEP_DIR", mkdtempSync(path.join(tmpdir(), "refused-")));
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ now: NOW, toFake: ["setTimeout", "clearTimeout", "Date"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** What Iceland's list answers, one after the other, the last one for good. When it was asked, in seconds from the first time, and when its warning was there. */
async function asked(answers: (() => Response)[], forMs: number) {
  const { want, knownOf } = await import("./keep");
  const at: number[] = [];
  let first = 0;
  let there = NaN;
  fetched.mockImplementation(async (url) => {
    if (url === LIST) {
      first ||= Date.now();
      at.push(Math.round((Date.now() - first) / 1000));
      return answers[Math.min(at.length, answers.length) - 1]!();
    }
    if (url === "https://api.vedur.is/west") return new Response(west);
    throw new Error("nobody else answers");
  });
  for (const end = Date.now() + forMs; Date.now() < end; await vi.advanceTimersByTimeAsync(500)) {
    want();
    await new Promise((r) => setImmediate(r));
    if (Number.isNaN(there) && knownOf("is")?.warnings.length) there = Math.round((Date.now() - first) / 1000);
  }
  return { at, there };
}
const good = () => new Response(list);
const bad = (status: number, after?: string) => () => new Response("", { status, headers: after ? { "retry-after": after } : {} });

for (const status of [500, 502, 503, 504, 403, 404])
  it(`a list that answers ${status} is asked again after 15 s, 30 s and one minute, whatever it says of waiting`, async () => {
    const { at, there } = await asked([bad(status, "3600"), bad(status), bad(status), good], 4 * 60_000);
    [0, 15, 45, 105].forEach((want, i) => expect(Math.abs(at[i]! - want), `${at.join()}`).toBeLessThanOrEqual(12));
    expect(there).toBeLessThanOrEqual(at[3]! + 2);
  });

it("one that answers 429 as long as it says, never less than a round nor more than ten minutes; without a word of it once after a minute, then with its rounds", async () => {
  const near = (at: number[], want: number[]) => want.forEach((w, i) => expect(Math.abs(at[i]! - w), `${at.join()}`).toBeLessThanOrEqual(12));
  near((await asked([bad(429, "60"), bad(429, "420"), bad(429, "3600"), good], 30 * 60_000)).at, [0, 300, 720, 1_320]);
});
it("(without a word of it)", async () => {
  const { at } = await asked([bad(429), bad(429), bad(429), good, bad(429), good], 30 * 60_000);
  [0, 60, 360, 660, 960, 1_020].forEach((w, i) => expect(Math.abs(at[i]! - w), `${at.join()}`).toBeLessThanOrEqual(12));
});
