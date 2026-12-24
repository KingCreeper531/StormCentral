import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Browser from "./browser";
import type { HazardsResponse } from "./hazards";

/**
 * The browser's own way to the warning map hangs: its file never comes, and never fails either. (What's in it hangs here, not the file: on a
 * busy machine, vitest sometimes loaded the real one when this function gave no answer.)
 */
vi.mock("./hazards", () => ({ hazardsFeed: new Promise(() => {}) }));
let browserFeed: typeof Browser.browserFeed;

const held = { alerts: [{ id: "urn:held" }], failed: [] } as unknown as HazardsResponse;
const run = async (p: Promise<HazardsResponse>) => {
  const t = Date.now();
  let took = -1;
  const said = p.then(
    (map) => ({ map, failed: false }),
    () => ({ map: null, failed: true }),
  );
  void said.then(() => (took = Date.now() - t));
  while (took < 0 && Date.now() - t < 60_000) await vi.advanceTimersByTimeAsync(100);
  return took < 0 ? "still waiting" : { ...(await said), took };
};

describe("the warning map while the code for loading it in the browser hangs", () => {
  beforeEach(async () => {
    // Each its own page: a question to the server that's still open is shared by the next one.
    vi.resetModules();
    ({ browserFeed } = await import("./browser"));
    await import("./hazard-packs-client");
    vi.useFakeTimers();
  });
  afterEach(() => void vi.useRealTimers());

  it("still comes from a slow server", async () => {
    // The packs' code may be on its way as well: the server answers any question after 12 seconds.
    const server = vi.fn(async (url: string, begun?: () => void) => {
      await new Promise((r) => setTimeout(r, 12_000));
      begun?.();
      if (url.includes("as=packs")) throw new Error("no packs");
      return held;
    });
    expect(await run(browserFeed<HazardsResponse>("/api/hazards?sources=nws", server))).toMatchObject({ map: held });
  });

  it("fails instead of waiting for good when the server doesn't answer either", async () => {
    const server = async () => Promise.reject(new Error("down"));
    expect(await run(browserFeed<HazardsResponse>("/api/hazards?sources=nws", server))).toMatchObject({ failed: true });
  });

  it("is what the server has of another country's when the rest can't be loaded", async () => {
    const partly: HazardsResponse = { ...held, failed: ["eccc"] };
    const server = async (url: string) => (url.includes("as=packs") ? Promise.reject(new Error("no packs")) : partly);
    expect(await run(browserFeed<HazardsResponse>("/api/hazards?sources=eccc", server))).toMatchObject({ map: partly });
  });
});
