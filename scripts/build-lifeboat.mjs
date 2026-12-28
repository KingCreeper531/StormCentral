#!/usr/bin/env node
/**
 * Makes website/lifeboat.html from src/lifeboat: one file, with the app's own code for reading and sorting warnings in it,
 * and of the Spanish words those that this code can say. After a change to any of that: `npm run lifeboat`. A test fails
 * when it was forgotten (scripts/lifeboat.test.ts).
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = path.resolve(import.meta.dirname, "..");
export const PAGE = path.join(root, "website/lifeboat.html");

/** Some dictionaries' words, by running their files. */
async function words() {
  const { outputFiles } = await build({
    stdin: { contents: 'export { ES } from "./src/lib/i18n/es"; export { LIFEBOAT } from "./src/lifeboat/words";', resolveDir: root },
    bundle: true, format: "esm", write: false, logLevel: "silent",
  });
  const { ES, LIFEBOAT } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);
  return { ...ES, ...LIFEBOAT };
}

/** The exact outline of the US would make the page half as large again, to know a place right at the border: there it counts as in the US, the careful side. */
const roughly = {
  name: "roughly",
  setup(b) {
    b.onResolve({ filter: /\/us-outline-exact$/ }, () => ({ path: "outline", namespace: "roughly" }));
    b.onLoad({ filter: /.*/, namespace: "roughly" }, () => ({ contents: "export const insideOutline = () => true;" }));
  },
};

/** The hazard map's colors stand beside the names of all alerts, and this page has no map of its own: 125 of them, close to a KB. */
const uncolored = {
  name: "uncolored",
  setup(b) {
    b.onLoad({ filter: /\/src\/lib\/alerts\.ts$/ }, ({ path: file }) => ({ contents: readFileSync(file, "utf8").replace(/"#[0-9a-f]{6}"/g, "0"), loader: "ts" }));
  },
};

/** It's one file, so none of its own can be missing, nor has to be asked for again (src/lib/until-there.ts). */
const whole = {
  name: "whole",
  setup(b) {
    b.onLoad({ filter: /\/src\/lib\/until-there\.ts$/ }, () => ({ contents: "export const untilThere = (load) => load;" }));
  },
};

async function code(spanish) {
  const { outputFiles } = await build({
    entryPoints: [path.join(root, "src/lifeboat/main.ts")],
    bundle: true, format: "iife", minify: true, charset: "utf8", write: false, logLevel: "warning",
    // Phones from 2018 on: iOS 12, Android's own browser of that year. What they lack is in src/lifeboat/old-phones.ts.
    target: "es2018",
    plugins: [roughly, uncolored, whole],
    alias: { "@": path.join(root, "src") },
    // `globalThis` is one of them.
    define: { globalThis: "window", __SPANISH__: JSON.stringify(spanish), "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_BUILD_TARGET": '"web"' },
  });
  return outputFiles[0].text;
}

/** Words in the code that are data there, and never on the page. */
const DATA = /^(?:[A-Z]|none|action|Cancel|Extreme|Unknown|Polygon|PDS|forecast)$/;

export async function lifeboat() {
  const all = await words();
  const page = readFileSync(path.join(root, "src/lifeboat/page.html"), "utf8");
  const bare = (await code({})) + page;
  // A word is in the code as it is, with its quotes escaped or not.
  const says = (en) => [en, JSON.stringify(en).slice(1, -1), en.replace(/\n/g, "\\n")].some((w) => ['"', "'", "`"].some((q) => bare.includes(q + w + q)));
  const spanish = Object.fromEntries(Object.entries(all).filter(([en]) => says(en) && !DATA.test(en)));
  const script = (await code(spanish)).trim().replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
  return { html: page.replace("<!--CODE-->", () => script), spanish };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { html, spanish } = await lifeboat();
  writeFileSync(PAGE, html);
  console.log(`${path.relative(root, fileURLToPath(pathToFileURL(PAGE)))}: ${(html.length / 1024).toFixed(1)} KB, ${Object.keys(spanish).length} Spanish words`);
}
