import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { expect, it } from "vitest";

const SRC = join(__dirname, "../../..");

/** The app's own files that come with `file` when a page loads it: what it imports, and what that imports, but not what's fetched later with `import()`. */
function comesWith(file: string): Set<string> {
  const found = new Set<string>();
  const look = (path: string) => {
    const name = relative(SRC, path);
    if (found.has(name)) return;
    found.add(name);
    for (const [, from] of readFileSync(path, "utf8").matchAll(/^(?:import|export)\s(?!type\b)(?:[^;"']*?\sfrom\s)?["']([^"']+)["']/gm)) {
      const at = from!.startsWith("@/") ? join(SRC, from!.slice(2)) : from!.startsWith(".") ? join(dirname(path), from!) : null;
      const real = at && [`${at}.ts`, `${at}.tsx`, join(at, "index.ts"), join(at, "index.tsx")].find((p) => existsSync(p));
      if (real) look(real);
    }
  };
  look(join(SRC, file));
  return found;
}

it("Professional mode comes without the panel that makes layers, which not everybody opens", () => {
  const files = comesWith("components/pro/professional-workspace.tsx");
  // The legend and the menu are always at hand.
  expect(files).toContain("components/pro/layers/layer-legend.tsx");
  expect(files).toContain("store/layer-store.ts");
  for (const f of ["layers-panel", "layer-editor", "code-editor", "rules-form", "layer-list", "shared-layer"]) expect(existsSync(join(SRC, `components/pro/layers/${f}.tsx`))).toBe(true);
  expect([...files].filter((f) => /layers\/(layers-panel|layer-editor|code-editor|rules-form|layer-list|share)|stormy\/compiler/.test(f))).toEqual([]);
});
