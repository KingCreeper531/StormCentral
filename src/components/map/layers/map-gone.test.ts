import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// On a change of theme these run once more with the map that has just been removed. MapLibre gives a removed map that's
// added to a style and a place among the workers again, and nobody takes them back: each old map stayed in memory.
it("whatever on the map depends on the theme asks first whether the map is still there", () => {
  const dir = "src/components/map/layers";
  const found: string[] = [];
  let looked = 0;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".tsx"))) {
    for (const [, body, deps] of readFileSync(`${dir}/${file}`, "utf8").matchAll(/\n {2}useEffect\(\(\) => \{\n(.*?)\n {2}\}, \[([^\]]*)\]\);/gs)) {
      if (!/\bmap\b/.test(deps!) || !/\b(dark|look|colors|satellite)\b/.test(deps!)) continue;
      looked++;
      // A control asks itself, when it draws.
      if (body!.includes("control.current?.update(")) continue;
      if (!/mapAlive\(map\)/.test(body!.split("\n").filter((l) => !l.trim().startsWith("//")).slice(0, 3).join("\n"))) found.push(`${file}: ${body!.split("\n")[0]!.trim()} [${deps}]`);
    }
  }
  expect(looked).toBeGreaterThan(5);
  expect(found).toEqual([]);
});
