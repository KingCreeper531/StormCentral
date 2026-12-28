import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Crossing } from "../water-marks/crossings";
import { CROSSINGS_FILES } from "../water-marks/crossings-file";

let all: Promise<Crossing[]> | null = null;
/** All roads that go under water, from the files the map gets (public/water): a megabyte in memory, read when a drive first needs them. */
export const crossings = (): Promise<Crossing[]> =>
  (all ??= Promise.all(
    Object.values(CROSSINGS_FILES).map(async (name) => (JSON.parse(await readFile(path.join(process.cwd(), "public/water", `crossings.${name}.json`), "utf8")) as [number, number, string, string, number][]).map(([lon, lat, road, creek, rate]) => ({ lon, lat, road, creek, rate }))),
  )
    .then((x) => x.flat())
    .catch((err: unknown) => {
      all = null;
      throw err;
    }));
