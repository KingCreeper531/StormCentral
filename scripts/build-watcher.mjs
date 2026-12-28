// Builds the desktop app's watcher (src/native/desktop/watch.ts) into one script for its engine: node scripts/build-watcher.mjs [file]
import { build } from "esbuild";
import { statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const file = path.resolve(process.argv[2] ?? path.join(root, "shell/watch/watch.js"));
// Where our own forecast is (lib/own-forecast), as in the hosted site's build.
const own = Object.fromEntries(["NEXT_PUBLIC_OWN_FORECAST", "NEXT_PUBLIC_OWN_FORECAST_FOR"].map((k) => [`process.env.${k}`, JSON.stringify((process.env.NEXT_PUBLIC_OWN_FORECAST && process.env[k]) || "")]));
const { metafile } = await build({
  absWorkingDir: root,
  entryPoints: ["src/native/desktop/watch.ts"],
  outfile: file,
  bundle: true,
  minify: true,
  metafile: true,
  format: "iife",
  target: "es2022",
  platform: "neutral",
  mainFields: ["module", "main"],
  define: { "process.env": "{}", "process.env.NEXT_PUBLIC_BUILD_TARGET": '"web"', "process.env.NODE_ENV": '"production"', ...own },
});
if (process.argv.includes("--what")) {
  const parts = Object.entries(Object.values(metafile.outputs)[0].inputs).sort((a, b) => b[1].bytesInOutput - a[1].bytesInOutput);
  for (const [name, { bytesInOutput }] of parts.slice(0, 45)) console.log(String(bytesInOutput).padStart(8), name);
}
console.log(`${file}: ${Math.round(statSync(file).size / 1024)} KB`);
