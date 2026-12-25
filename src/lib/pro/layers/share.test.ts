import { describe, expect, it } from "vitest";
import { random } from "../nexrad/test-sweeps";
import { LIMITS } from "./model";
import { READY_MADE } from "./ready-made";
import { layerHash, layerLink, readLayerHash } from "./share";
import { workedMs } from "@/lib/test-speed";

const CODE = READY_MADE[0]!.code;
/** A link as someone could make one by hand: any bytes, and a checksum that fits. */
const forged = (text: string | Uint8Array, version = "1") => {
  const bytes = typeof text === "string" ? new TextEncoder().encode(text) : text;
  let h = 0x811c9dc5;
  const s = typeof text === "string" ? text : "";
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return `#layer=${version}.${Buffer.from(bytes).toString("base64url")}.${(h >>> 0).toString(36)}`;
};

describe("a link with a layer", () => {
  it.each(READY_MADE.map((l) => [l.id, l.code]))("holds %s and nothing else", (_, code) => {
    const link = layerLink(code, "https://example.com");
    const url = new URL(link);
    // Nothing of the layer goes to a server.
    expect(`${url.origin}${url.pathname}${url.search}`).toBe("https://example.com/?mode=professional");
    expect(readLayerHash(url.hash)).toEqual({ code });
    expect(link.length).toBeLessThan(1200);
  });
  it("keeps every letter, and the longest code there can be", () => {
    const code = `layer "Año"\n# ${"ñ".repeat(2000)}🌪\n`;
    expect(readLayerHash(`#${layerHash(code)}`)).toEqual({ code });
    const most = `# ${"€".repeat(LIMITS.code - 2)}`;
    expect(readLayerHash(`#${layerHash(most)}`)).toEqual({ code: most });
    // Tidied on the way, so both sides have the same text.
    expect(readLayerHash(`#${layerHash("a\r\nb  \n\n")}`)).toEqual({ code: "a\nb\n" });
  });
  it("is another thing than the app's other addresses", () => {
    for (const h of ["", "#", "#account", "#layers=1.x.y", "#xlayer=1.a.b", "layer"]) expect(readLayerHash(h)).toBeNull();
  });
  it("says so when it was cut off or changed", () => {
    const whole = layerHash(CODE);
    for (const n of [6, 7, 8, 9, 20, whole.length >> 1, whole.length - 8, whole.length - 1]) expect([n, readLayerHash(`#${whole.slice(0, n)}`)]).toEqual([n, { problem: "damaged" }]);
    expect(readLayerHash(`#${whole.replace("1.", "1.A")}`)).toEqual({ problem: "damaged" });
    expect(readLayerHash(`#${whole}.more`)).toEqual({ problem: "damaged" });
  });
  it("says so when a newer app made it", () => {
    expect(readLayerHash("#layer=2.anything$at&all")).toEqual({ problem: "newer" });
  });
  it.each([
    ["writing that's turned around", forged("layer \"x\"\u202e\ncolor")],
    ["characters nobody can see", forged("layer \"x\u200b\"")],
    ["a zero byte", forged("a\0b")],
    ["nothing", forged(" \n")],
    ["windows line breaks", forged("a\r\nb")],
    ["letters put together from parts", forged("a\u0301")],
    ["too much", forged("x".repeat(LIMITS.code + 1))],
    ["far too much", `#layer=1.${"A".repeat(5_000_000)}.x`],
  ])("refuses %s", (_, link) => {
    const t = workedMs();
    expect(readLayerHash(link)).toEqual({ problem: "refused" });
    expect(workedMs() - t).toBeLessThan(100);
  });
  it.each([
    ["bytes that aren't text", forged(Uint8Array.from([0xff, 0xfe, 0x80]))],
    ["half a character", forged(Uint8Array.from([0xe2, 0x82]))],
    ["an address with percent signs", "#layer=1.%3Cscript%3E.abc"],
    ["a script", "#layer=<script>alert(1)</script>"],
    ["no version", "#layer=.."],
  ])("isn't fooled by %s", (_, link) => {
    expect(readLayerHash(link)).toEqual({ problem: "damaged" });
  });
  it("never throws, whatever it's given", () => {
    const next = random(3);
    const signs = "#layer=1.AZaz09-_.%+/=\u202e\0 é";
    for (let n = 0; n < 3000; n++) {
      const tail = Array.from({ length: Math.floor(next() * 40) }, () => signs[Math.floor(next() * signs.length)]).join("");
      const r = readLayerHash(`#layer=1.${tail}`);
      expect(r).toHaveProperty("problem");
    }
  });
});
