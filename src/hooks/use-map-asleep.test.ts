import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const src = path.resolve(import.meta.dirname, "..");
/** All files that a file brings in with it, through the ones it imports. */
function brings(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, from] of readFileSync(file, "utf8").matchAll(/^(?:import|export)\s(?!type\b)[^;]*?from "([^"]+)"/gm)) {
    const base = from!.startsWith("@/") ? path.join(src, from!.slice(2)) : from!.startsWith(".") ? path.resolve(path.dirname(file), from!) : null;
    if (!base) continue;
    const [dir, name] = [path.dirname(base), path.basename(base)];
    const hit = readdirSync(dir).find((f) => f === `${name}.ts` || f === `${name}.tsx`);
    if (hit) brings(path.join(dir, hit), seen);
  }
  return seen;
}

describe("a map that's gone because nobody looks", () => {
  it("has nothing to do with checking for warnings", () => {
    const files = [...brings(path.join(src, "components/alerts/alert-checks.tsx"))].map((f) => path.relative(src, f));
    expect(files.length).toBeGreaterThan(20);
    expect(files.filter((f) => /map-view|use-map-asleep|worker-rest|nowcast-client|nowcast-run/.test(f))).toEqual([]);
  });
});
