import path from "node:path";
import { build } from "esbuild";
import { expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../../..");
/** All of our own files that go along with one, whenever they load. */
async function goesAlong(entry: string): Promise<string[]> {
  const { metafile } = await build({ entryPoints: [path.join(root, entry)], bundle: true, write: false, metafile: true, splitting: true, format: "esm", outdir: "x", packages: "external", platform: "node", conditions: ["react-server"], tsconfig: path.join(root, "tsconfig.json"), logLevel: "silent", external: ["#*"], loader: { ".css": "empty" } });
  return Object.keys(metafile.inputs).map((f) => path.relative(root, path.resolve(f)));
}

/**
 * Other countries' warnings bring no notification and touch nothing of the US's and Canada's: neither what checks for
 * those, on a page, on our server and in the app, nor the feeds of theirs that pages and phones ask, knows of them.
 */
it.each([
  "src/lib/alerting/engine.ts", "src/components/alerts/alert-checks.tsx", "src/components/alerts/more-checks.ts", "src/components/alerts/keep-widget.tsx", "src/lib/server/push/watch.ts", "src/lib/push/worker.ts", "src/native/runner/background.ts",
  "src/lib/feeds/alerts.ts", "src/lib/feeds/hazards.ts", "src/lib/feeds/canada-alerts.ts", "src/lib/server/ready.ts", "src/lib/broadcast/model.ts",
])("%s has nothing of lib/world", async (entry) => {
  const files = await goesAlong(entry);
  expect(files).toContain(entry);
  expect(files.filter((f) => /(^|\/)world(-|\/)/.test(f))).toEqual([]);
});
