import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import type { HazardsResponse } from "@/lib/feeds/hazards";
import { hazardsOf } from "./queries";

const says = vi.hoisted(() => ({ next: null as unknown }));
vi.mock("@/lib/api/http", async (real) => ({ ...(await real<object>()), getJson: async () => says.next }));
const iso = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
const alert = (id: string) => ({ id, event: "Winter Storm Warning", source: "nws", category: "warning", severity: "Severe", rank: 50, tags: [], sent: iso(-60), expires: iso(300), ends: iso(300) }) as unknown as WeatherAlert;
const answer = (alerts: WeatherAlert[], more: Partial<HazardsResponse> = {}): HazardsResponse => ({ alerts, updated: iso(0), failed: [], ...more });
let client: QueryClient;
const ask = async (next: HazardsResponse) => {
  says.next = next;
  return (await client.fetchQuery({ ...hazardsOf("nws"), staleTime: 0, retry: false })).alerts.map((a) => a.id);
};
beforeEach(() => {
  client = new QueryClient();
});

it("the map keeps a list whose source can't be had, by code that is loaded only then", async () => {
  expect(await ask(answer([alert("a"), alert("b")]))).toEqual(["a", "b"]);
  expect(await ask(answer([], { failed: ["nws"] }))).toEqual(["a", "b"]);
  // The answer says which outlines it lacks: that one is kept, the rest is news.
  expect(await ask(answer([alert("b"), alert("c")], { failed: ["nws"], missing: ["a"] }))).toEqual(["b", "c", "a"]);
  expect(await ask(answer([alert("c")]))).toEqual(["c"]);
});

it("without that code the page keeps what it has, and an answer with something in it still counts", async () => {
  vi.resetModules();
  vi.doMock("@/lib/hazards-kept", () => {
    throw new Error("the file didn't come");
  });
  const { hazardsOf: fresh } = await import("./queries");
  const query = { ...fresh("nws"), staleTime: 0, retry: false } as Parameters<QueryClient["fetchQuery"]>[0];
  const ids = async (next: HazardsResponse) => ((says.next = next), ((await client.fetchQuery(query)) as HazardsResponse).alerts.map((a) => a.id));
  expect(await ids(answer([alert("a")]))).toEqual(["a"]);
  await expect(ids(answer([], { failed: ["nws"] }))).rejects.toThrow();
  expect((client.getQueryData(query.queryKey) as HazardsResponse).alerts.map((a) => a.id)).toEqual(["a"]);
  expect(await ids(answer([alert("b")], { failed: ["nws"], missing: ["a"] }))).toEqual(["b"]);
  vi.doUnmock("@/lib/hazards-kept");
});
