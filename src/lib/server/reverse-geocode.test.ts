import { afterEach, expect, it, vi } from "vitest";
import { placeNameAt } from "./reverse-geocode";

const own = vi.hoisted(() => ({ name: null as string | null }));
vi.mock("./place-search", () => ({ ownPlaceName: async () => own.name }));
afterEach(() => vi.unstubAllGlobals());

it("tells nobody a report's position when our own lists name it, and otherwise to about a kilometre", async () => {
  const asked = vi.fn<(url: string) => Promise<Response>>(async () => Response.json({ address: { town: "Moore", "ISO3166-2-lvl4": "US-OK" } }));
  vi.stubGlobal("fetch", asked);
  own.name = "Norman, OK";
  expect(await placeNameAt(35.33951, -97.48671)).toBe("Norman, OK");
  expect(asked).not.toHaveBeenCalled();
  own.name = null;
  expect(await placeNameAt(35.33951, -97.48671)).toBe("Moore, OK");
  expect(asked.mock.calls[0]![0]).toMatch(/&lat=35\.34&lon=-97\.49$/);
});
