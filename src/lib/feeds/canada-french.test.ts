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
const forget = () => delete (globalThis as { __stormcentralCanada?: unknown }).__stormcentralCanada;
/** A copy of its own, as each address of the built server has one. */
const copy = async () => {
  vi.resetModules();
  return { french: (await import("./canada-french")).canadaFrenchFeed, list: (await import("./canada-list")).canadaList };
};
const asked = (a = shown!) => new URLSearchParams({ id: a.id, version: canadaVersion(a) });
it("comes from the list the server holds, whichever of its addresses loaded it; without any it loads one, a phone doesn't", async () => {
  forget();
  upstreamJson.mockReset().mockResolvedValue({ timeStamp: new Date(NOW).toISOString(), features: LIST });
  const server = await copy();
  await expect(server.french.load(asked())).resolves.toMatchObject({ name: "Avertissement de pluie" });
  await (await copy()).list();
  await (await copy()).french.load(asked());
  await expect(server.french.load(new URLSearchParams({ id: shown!.id, version: "0" }))).rejects.toMatchObject({ status: 404 });
  for (const bad of [{ id: "x", version: "0" }, { id: shown!.id, version: "" }, { id: "eccc-<b>", version: "0" }]) await expect(server.french.load(new URLSearchParams(bad))).rejects.toMatchObject({ status: 400 });
  expect(upstreamJson).toHaveBeenCalledOnce();
  forget();
  const phone = await copy();
  vi.stubGlobal("window", {});
  await expect(phone.french.load(asked())).rejects.toMatchObject({ status: 404 });
  expect(upstreamJson).toHaveBeenCalledOnce();
});

it("still has the version before, for whoever's map is a minute behind", async () => {
  forget();
  const later = LIST.map((f) => ({ ...f, properties: { ...f.properties, published: "2026-12-24T11:59:00.000Z", publication_datetime: "2026-12-24T11:59:00.000Z", alert_text_en: "Rain goes on.", alert_text_fr: "La pluie continue." } }));
  upstreamJson.mockReset().mockResolvedValueOnce({ features: LIST }).mockResolvedValueOnce({ features: later });
  const { french, list } = await copy();
  await list();
  vi.setSystemTime(NOW + 60_000);
  await list();
  const newer = parseEccc({ features: later } as Parameters<typeof parseEccc>[0], NOW)[0]!;
  await expect(french.load(asked(newer))).resolves.toMatchObject({ text: "La pluie continue." });
  await expect(french.load(asked())).resolves.toMatchObject({ text: "On prévoit de la pluie, parfois forte." });
  expect(upstreamJson).toHaveBeenCalledTimes(2);
  forget();
});

it("an alert keeps its id through its updates, by Canada's own number, and the French is the newest version's", () => {
  const numbered = (list: EcccFeature[], n: string) => list.map((f, i) => ({ ...f, id: `${n}_fea1-${i}` }));
  const parse = (features: EcccFeature[]) => parseEccc({ features } as Parameters<typeof parseEccc>[0], NOW);
  const before = numbered(LIST, "559");
  const after = before.map((f) => ({ ...f, properties: { ...f.properties, published: "2026-12-24T11:40:00Z", publication_datetime: "2026-12-24T11:40:00Z", alert_text_en: "Rain goes on.", alert_text_fr: "La pluie continue." } }));
  const [[a], [b]] = [parse(before), parse(after)];
  expect(b!.id).toBe(a!.id);
  expect(b!.description).toBe("Rain goes on.");
  expect(ecccFrench(after, b!.id, canadaVersion(b!), NOW)!.text).toBe("La pluie continue.");
  // The old words are never given beside the new ones, nor the other way round.
  expect(ecccFrench(after, a!.id, canadaVersion(a!), NOW)).toBeNull();
  expect(ecccFrench(before, b!.id, canadaVersion(b!), NOW)).toBeNull();
  // Another number is another alert, and two texts under one number are two.
  expect(parse(numbered(LIST, "560"))[0]!.id).not.toBe(a!.id);
  const two = parse([before[0]!, after[1]!]);
  expect(new Set(two.map((x) => x.id)).size).toBe(2);
  // Whichever stands first in the list.
  const byWords = (list: typeof two) => Object.fromEntries(list.map((x) => [x.description, x.id]));
  expect(byWords(parse([after[1]!, before[0]!]))).toEqual(byWords(two));
});
