import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const W = process.argv[2], D = process.argv[3], variant = process.argv[4] ?? "new";
const req = createRequire(W + "/package.json");
const esbuild = req("esbuild");
await esbuild.build({ entryPoints: [D + "/entry.tsx"], bundle: true, format: "esm", splitting: true, outdir: D + "/out-" + variant, jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' , "process.env": "{}"}, nodePaths: [W + "/node_modules"], tsconfigRaw: { compilerOptions: { jsx: "react-jsx" } },
  plugins: [{ name: "a", setup(b) { b.onResolve({ filter: /^@\// }, (a) => { if (variant === "old" && a.path.endsWith("place-results")) return { path: D + "/old-place-results.tsx" }; const base = path.join(W, "src", a.path.slice(2)); for (const e of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) if (fs.existsSync(base + e) && fs.statSync(base + e).isFile()) return { path: base + e }; });
    b.onResolve({ filter: /place-results$/ }, (a) => variant === "cure" ? { path: D + "/cure-place-results.tsx" } : variant === "old" ? { path: D + "/old-place-results.tsx" } : undefined);
  } }], logLevel: "error" });
if (!fs.existsSync(D + "/app.css")) {
  const postcss = createRequire(req.resolve("@tailwindcss/postcss"))("postcss");
  const tw = req("@tailwindcss/postcss");
  const from = W + "/src/app/globals.css";
  const r = await postcss([tw({ base: W })]).process(fs.readFileSync(from, "utf8"), { from, to: D + "/app.css" });
  fs.writeFileSync(D + "/app.css", r.css);
}
fs.writeFileSync(D + `/${variant}.html`, `<!doctype html><html lang="en" data-theme="dark"><head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script type="module" src="/out-${variant}/entry.js"></script></body></html>`);
