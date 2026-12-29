import { afterEach, expect, it, vi } from "vitest";
import { satelliteTileUrl } from "@/lib/radar/satellite";
import { goesTile } from "./goes-protocol";

vi.mock("maplibre-gl", () => ({ addProtocol: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

const answer = (bytes: number, type = "image/png") => vi.stubGlobal("fetch", async () => new Response(new Uint8Array(bytes), { headers: { "content-type": type } }));
const at = (bbox: string) => satelliteTileUrl("infrared", "east", Date.UTC(2026, 11, 28, 21)).replace("{bbox-epsg-3857}", bbox);
const MEXICO = at("-11271098,1878516,-10018754,3130860");
const EUROPE = at("0,6261721,1252344,7514065");

it("takes an empty tile over Mexico for one that isn't there yet, and past the Earth's edge for what it is", async () => {
  answer(334);
  await expect(goesTile(MEXICO)).rejects.toThrow();
  await expect(goesTile(EUROPE)).resolves.toHaveProperty("byteLength", 334);
  answer(24_650);
  await expect(goesTile(MEXICO)).resolves.toHaveProperty("byteLength", 24_650);
  answer(900, "text/xml");
  await expect(goesTile(MEXICO)).rejects.toThrow();
});
