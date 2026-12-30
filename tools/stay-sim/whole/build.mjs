import { createRequire } from "node:module"; import path from "node:path"; import { readFileSync } from "node:fs";
const here = import.meta.dirname, B = path.join(here, ".."); const { build } = createRequire(B + "/package.json")("esbuild");
for (const v of ["new", "live"]) for (const entry of process.argv.slice(2)) await build({ entryPoints: [path.join(here, entry)], outfile: path.join(here, "out", `${entry.replace(/\.ts$/, "")}-${v}.mjs`), bundle: true, format: "esm", platform: "node", target: ["node22"], logLevel: "warning", define: { VERSION: JSON.stringify(v) },
  alias: { "@v": v === "new" ? path.join(B, "src/lib") : path.join(B, "tools/stay-sim/live/src/lib") },
  plugins: [{ name: "x", setup(b) {
    b.onResolve({ filter: /^node:fs(\/promises)?$/ }, (a) => (/kept-lists\.ts$/.test(a.importer) ? { path: path.join(B, "tools/stay-sim/rule/fs-shim.mjs") } : undefined));
    b.onResolve({ filter: /^server-only$/ }, () => ({ path: path.join(B, "tools/stay-sim/rule/empty.mjs") }));
    b.onResolve({ filter: /fetch-straight$/ }, () => ({ path: path.join(here, "net.mjs") }));
    b.onResolve({ filter: /^\.\/helper$/ }, (a) => (/keep\.ts$/.test(a.importer) ? { path: path.join(here, "helper.mjs") } : undefined));
    if (v === "live") b.onResolve({ filter: /^@reader$/ }, () => ({ path: path.join(here, "live-reader.ts") }));
    else b.onResolve({ filter: /^@reader$/ }, () => ({ path: path.join(B, "src/lib/server/world/reader.ts") }));
  } }] });
