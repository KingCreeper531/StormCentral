import { createRequire } from "node:module";
import fs from "node:fs";
const W = process.argv[2], D = process.argv[3];
const esbuild = createRequire(W + "/package.json")("esbuild");
await esbuild.build({ stdin: { contents: `export { readList } from "${W}/src/lib/place-search/format"; export { placeSearch } from "${W}/src/lib/place-search/search";`, resolveDir: W }, bundle: true, format: "esm", platform: "node", outfile: D + "/search.mjs", logLevel: "error" });
