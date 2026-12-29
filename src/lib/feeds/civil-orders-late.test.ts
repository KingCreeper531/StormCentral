import { afterEach, expect, it, vi } from "vitest";
import { ownList } from "./alerts";

afterEach(() => void vi.unstubAllGlobals());

// Nothing here has imported civil-orders-known: a page that starts hasn't either.
it("a place's own list brings the code for a civil emergency message with it", async () => {
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  const properties = { id: "c", event: "Civil Emergency Message", severity: "Severe", status: "Actual", messageType: "Alert", sent: at(-6e4), effective: at(-6e4), expires: at(36e5), areaDesc: "Cleveland, OK", description: "A mandatory evacuation has been ordered for Southtown.", parameters: {} };
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ features: [null, {}, { type: "Feature", geometry: null, properties }] })));
  const { alerts } = await ownList({ lat: 35.25, lon: -97.45 }, 0);
  expect(alerts.map((a) => a.order)).toEqual([{ level: 2, says: "A mandatory evacuation has been ordered for Southtown", name: "Evacuation Ordered" }]);
});
