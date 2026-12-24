import { spawnSync } from "node:child_process";
import path from "node:path";
import { expect, it } from "vitest";

/** The tests of scripts/build-places.py, in its own language: scripts/places/test_places.py. */
const python = (...args: string[]) => spawnSync("python3", ["-I", ...args], { encoding: "utf8", timeout: 60_000 });

it.skipIf(python("-c", "import sys; sys.exit(sys.version_info < (3, 11))").status !== 0)(
  "scripts/build-places.py reads and cleans its lists",
  () => {
    const run = python(path.resolve(import.meta.dirname, "places/test_places.py"));
    expect(run.status, run.stderr).toBe(0);
  },
  70_000,
);
