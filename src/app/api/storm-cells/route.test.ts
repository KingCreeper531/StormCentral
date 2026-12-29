import { afterEach, expect, it, vi } from "vitest";
import type { StormCellsResponse } from "@/lib/feeds/storm-cells";
import { stormCellsFeed } from "@/lib/feeds/storm-cells";
import { GET } from "./route";

afterEach(() => vi.restoreAllMocks());

it("gives the storms with their word, and the apps the word alone", async () => {
  const list = { cells: [{ id: "TLX-A3", tvs: "TVS", lat: 35, lon: -97, small: true }, { id: "TLX-B1", tvs: "TVS" }], updated: "2031-05-04T00:00:00.000Z" } as StormCellsResponse;
  vi.spyOn(stormCellsFeed, "load").mockResolvedValue(list);
  const ask = async (q: string) => (await GET(new Request(`http://localhost/api/storm-cells${q}`))).json();
  expect(await ask("")).toEqual(list);
  expect(await ask("?small")).toEqual({ small: [["TLX-A3", 35, -97]], updated: list.updated });
});
