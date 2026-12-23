/**
 * Compiles the app's Stormy programs: each `src/lib/stormy/kernels/*.stormy`
 * becomes a `.ts` file beside it, which is committed (the compiler itself never
 * runs in the app). A test fails when one is out of date.
 *
 *   npm run stormy              all of them
 *   npm run stormy nowcast      only this one
 *   npm run stormy -- --look nowcast   prints its plain JavaScript instead
 */
import { build } from "esbuild";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/lib/stormy");
const kernels = path.join(root, "kernels");
const args = process.argv.slice(2);
const look = args.includes("--look");
const only = args.filter((a) => !a.startsWith("--")).map((a) => path.basename(a, ".stormy"));

const load = async (file) => {
  const out = await build({ entryPoints: [path.join(root, "compiler", file)], bundle: true, format: "esm", platform: "node", write: false });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
};
const { wrap } = await load("wrap.ts");

let bad = false;
for (const file of readdirSync(kernels).filter((f) => f.endsWith(".stormy"))) {
  const name = path.basename(file, ".stormy");
  if (only.length && !only.includes(name)) continue;
  try {
    const made = wrap(name, readFileSync(path.join(kernels, file), "utf8"));
    if (look) {
      console.log(made);
      continue;
    }
    const to = path.join(kernels, `${name}.ts`);
    writeFileSync(to, made);
    console.log(`${file}: ${Math.round((made.length / 1024) * 10) / 10} kB`);
  } catch (e) {
    bad = true;
    console.error(e.name === "StormyErrors" ? e.message : e);
  }
}
if (bad) process.exitCode = 1;
