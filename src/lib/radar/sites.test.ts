import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { NEXRAD_SITES } from "./sites";
import { SITES_TABLE } from "./sites-table";

it("has every radar of the table, to the last digit", () => {
  expect(SITES_TABLE.length).toBe(157);
  expect(NEXRAD_SITES).toEqual(SITES_TABLE);
});

it("is packed from the table", () => {
  const digits = (value: number, n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(35 + (Math.floor(value / 90 ** (n - 1 - i)) % 90)).replace("\\", "~")).join("");
  const packed = {
    IDS: SITES_TABLE.map((r) => r[0].replace(/^K/, "")).join(","),
    PLACES: SITES_TABLE.map((r) => r[1]).join(","),
    STATES: SITES_TABLE.map((r) => r[2]).join(""),
    AT: SITES_TABLE.map((r) => digits(Math.round(r[3] * 1e4), 3) + digits(Math.round(r[4] * 1e4) + 1.8e6, 4)).join(""),
  };
  const file = readFileSync(path.join(import.meta.dirname, "sites.ts"), "utf8");
  for (const [name, text] of Object.entries(packed)) expect(file, `src/lib/radar/sites.ts, ${name}`).toContain(`const ${name} = ${JSON.stringify(text)};`);
});
