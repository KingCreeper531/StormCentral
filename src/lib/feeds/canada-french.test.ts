import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { canadaVersion } from "../canada-details";
import type { EcccFeature } from "./canada-list";
import { ecccFrench, parseEccc } from "./hazards";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const box = (x: number) => ({ type: "Polygon", coordinates: [[[x, 45], [x + 1, 45], [x + 1, 46], [x, 46], [x, 45]]] });
const entry = (x: number, en: string, fr: string | undefined, more: Partial<EcccFeature["properties"]> = {}): EcccFeature => ({
  id: `f${x}`,
  geometry: box(x),
  properties: {
    alert_code: "RFW", alert_type: "warning", alert_name_en: "rainfall warning", alert_name_fr: "avertissement de pluie", province: "QC", published: "2026-12-24T11:00:00Z", publication_datetime: "2026-12-24T11:00:00Z", event_end_datetime: "2026-12-24T20:00:00Z",
    alert_text_en: "Rain, at times heavy, is expected.", alert_text_fr: "On prévoit de la pluie, parfois forte.", feature_name_en: en, feature_name_fr: fr, risk_colour_en: "yellow", status_en: "issued", ...more,
  },
});
const LIST = [entry(-72, "Quebec", "région de Québec"), entry(-74, "Montreal", "Montréal")];
const [shown] = parseEccc({ features: LIST } as Parameters<typeof parseEccc>[0], NOW);

it("gives the French of the very alert that's shown: its name, regions and text", () => {
  expect(shown).toMatchObject({ areaDesc: "Quebec; Montreal", sent: "2026-12-24T11:00:00.000Z" });
  expect(ecccFrench(LIST, shown!.id, canadaVersion(shown!), NOW)).toEqual({ name: "Avertissement de pluie", areaDesc: "Région de Québec; Montréal", text: "On prévoit de la pluie, parfois forte." });
});

it("gives none of another version: other words, another time, other regions, or over", () => {
  const french = (list: EcccFeature[], now = NOW) => ecccFrench(list, shown!.id, canadaVersion(shown!), now);
  const changed = (more: Partial<EcccFeature["properties"]>) => LIST.map((f) => ({ ...f, properties: { ...f.properties, ...more } }));
  // Without a time of its own the number may stay the same: the words still differ far down.
  const long = "x".repeat(130);
  const [first] = parseEccc({ features: changed({ alert_text_en: `${long} until noon` }) } as Parameters<typeof parseEccc>[0], NOW);
  expect(ecccFrench(changed({ alert_text_en: `${long} until six` }), first!.id, canadaVersion(first!), NOW)).toBeNull();
  expect(french(changed({ published: "2026-12-24T11:30:00Z", publication_datetime: "2026-12-24T11:30:00Z" }))).toBeNull();
  expect(french(changed({ publication_datetime: "2026-12-24T11:30:00Z" }))).toBeNull();
  expect(french(LIST.slice(0, 1))).toBeNull();
  expect(french(LIST, Date.parse("2026-12-24T21:00:00Z"))).toBeNull();
  expect(ecccFrench(LIST, "eccc-QC-RFW-other", canadaVersion(shown!), NOW)).toBeNull();
});

it("gives none without a French name or text, and a region's English name where it has no other", () => {
  const got = (more: Partial<EcccFeature["properties"]>) => ecccFrench(LIST.map((f) => ({ ...f, properties: { ...f.properties, ...more } })), shown!.id, canadaVersion(shown!), NOW);
  expect(got({ alert_text_fr: " " })).toBeNull();
  expect(got({ alert_name_fr: undefined })).toBeNull();
  expect(got({ feature_name_fr: undefined })!.areaDesc).toBe("Quebec; Montreal");
});

it("finds every alert of a real list", () => {
  const { alerts } = JSON.parse(readFileSync(join(__dirname, "__fixtures__/canada-alerts.json"), "utf8")) as { alerts: Record<string, { after: EcccFeature }> };
  const now = Date.parse("2026-12-24T10:00:00Z");
  const list = Object.values(alerts).map((a) => a.after).filter((f) => f.geometry);
  const map = parseEccc({ features: list } as Parameters<typeof parseEccc>[0], now);
  expect(map.length).toBeGreaterThan(2);
  for (const a of map) expect(ecccFrench(list, a.id, canadaVersion(a), now), a.id).toMatchObject({ name: expect.stringMatching(/^[A-ZÀ-Ý]/) as string });
});

const upstreamJson = vi.hoisted(() => vi.fn());
vi.mock("./upstream", async (real) => ({ ...(await real<object>()), upstreamJson }));

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("comes from the list that's here; a server loads one when it has none, a phone doesn't", async () => {
  const raw = { timeStamp: new Date(NOW).toISOString(), features: LIST };
  upstreamJson.mockResolvedValue(raw);
  const q = new URLSearchParams({ id: shown!.id, version: canadaVersion(shown!) });
  const load = async () => {
    vi.resetModules();
    return (await import("./canada-french")).canadaFrenchFeed;
  };
  const server = await load();
  await expect(server.load(q)).resolves.toMatchObject({ name: "Avertissement de pluie" });
  await server.load(q);
  expect(upstreamJson).toHaveBeenCalledOnce();
  await expect(server.load(new URLSearchParams({ id: shown!.id, version: "0" }))).rejects.toMatchObject({ status: 404 });
  for (const bad of [{ id: "x", version: "0" }, { id: shown!.id, version: "" }, { id: "eccc-<b>", version: "0" }]) await expect(server.load(new URLSearchParams(bad))).rejects.toMatchObject({ status: 400 });
  expect(upstreamJson).toHaveBeenCalledOnce();
  const phone = await load();
  vi.stubGlobal("window", {});
  await expect(phone.load(q)).rejects.toMatchObject({ status: 404 });
  expect(upstreamJson).toHaveBeenCalledOnce();
});
