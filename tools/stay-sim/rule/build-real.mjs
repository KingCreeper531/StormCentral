import { createRequire } from "node:module";
import path from "node:path";
const WT = path.resolve(import.meta.dirname, "../../..");
const { build } = createRequire(WT + "/package.json")("esbuild");
const here = import.meta.dirname;
const [entry] = process.argv.slice(2);
await build({
  entryPoints: [path.join(here, entry)], outfile: path.join(here, "out", entry.replace(/\.ts$/, ".mjs")), bundle: true, format: "esm", platform: "node", target: ["node22"], logLevel: "warning",
  alias: { "@branch": WT + "/src/lib", "@live": path.join(here, "../live/src/lib") },
  plugins: []});
