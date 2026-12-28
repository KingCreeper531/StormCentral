import fs from "node:fs";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { startOwn } from "./own-map-start";

const told = vi.hoisted(() => vi.fn());
vi.mock("maplibre-gl", () => ({ addProtocol: told }));

it("tells the map library who has our tiles, along with getting them ready", () => {
  const m = { startOwnMap: vi.fn(), SCHEME: "own-map" as const, ownProtocol: vi.fn() };
  const houses = () => true;
  startOwn(m, houses);
  expect(m.startOwnMap).toHaveBeenCalledWith(houses);
  expect(told).toHaveBeenCalledWith("own-map", m.ownProtocol);
});

it("is how every map starts it: without the library's part a map stays empty (the gauges' did)", () => {
  const src = path.resolve(import.meta.dirname, "../..");
  const files = (fs.readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
  const alone = files.filter((f) => /\bstartOwnMap\(/.test(fs.readFileSync(path.join(src, f), "utf8")));
  expect(alone.sort()).toEqual(["components/map/own-map-protocol.ts", "components/map/own-map-start.ts", "components/radar/map-stage.tsx"]);
});

it("nothing asks for all of the map library: the build would leave nothing of it out, for anybody", () => {
  const src = path.resolve(import.meta.dirname, "../..");
  const files = (fs.readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
  const all = files.filter((f) => /[^\w]import\("maplibre-gl"\)(?!\.)|import \* as \w+ from "maplibre-gl"/.test(fs.readFileSync(path.join(src, f), "utf8").replace(/^\s*(\/\/|\*).*$/gm, "").replace(/const \{[^}]*\} = await import\("maplibre-gl"\)/g, "")));
  expect(all).toEqual([]);
});
