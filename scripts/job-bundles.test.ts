import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { build, type Plugin } from "esbuild";
import { describe, expect, it } from "vitest";

// Several jobs on GitHub bundle a script and run it without installing the app's packages, to start fast. An import that
// brings a package in works here and in every other test, and then every run of the job fails. vps/forecast.sh does the same
// with the forecast server, after installing the packages it names itself, and vps/europe.sh with the radar pictures.
const root = path.resolve(import.meta.dirname, "..");
const files = [...readdirSync(path.join(root, ".github/workflows")).map((f) => `.github/workflows/${f}`), "vps/forecast.sh", "vps/europe.sh"];
const jobs = files.flatMap((file) => {
  const text = readFileSync(path.join(root, file), "utf8");
  const installed = file.startsWith("vps/") ? [...text.matchAll(/npm install --prefix [^\n]*/g)].flatMap(([line]) => [...line.matchAll(/ (@?[^\s@]+)@[\d.]+(?=\s|$)/g)].map((m) => m[1]!)) : [];
  return [...text.matchAll(/(?:npx --yes esbuild@\S+|\/\.bin\/esbuild") (\S+\.ts) ([^\n]*)/g)].map((m) => ({
    file,
    entry: m[1]!,
    alias: Object.fromEntries([...m[2]!.matchAll(/--alias:([^\s=]+)=(\S+)/g)].map((e) => [e[1]!, e[2]!])),
    external: [...installed, ...[...m[2]!.matchAll(/--external:(\S+)/g)].map((e) => e[1]!)],
  }));
});

/** As on a machine without node_modules: a package that isn't named external can't be found. */
const noPackages = (external: readonly string[]): Plugin => ({
  name: "no-packages",
  setup(b) {
    b.onResolve({ filter: /.*/ }, ({ path: what, importer, kind }) => {
      if (kind === "entry-point" || external.some((e) => what === e || what.startsWith(`${e}/`)) || what.startsWith("node:")) return;
      // Our own files, by path or by the "@/" of tsconfig.json, but not a package's by its path.
      if (/^(\.{0,2}|@)\//.test(what) && !what.includes("node_modules")) return;
      return { errors: [{ text: `${path.relative(root, importer)} needs ${what}, which this job doesn't have` }] };
    });
  },
});

describe("jobs that run without the app's packages", () => {
  it("are found in the workflows", () => {
    expect(jobs.map((j) => j.entry)).toEqual(expect.arrayContaining(["shorts/main.ts", "shorts/breaking-check.ts", "forecast-server/serve.ts", "radar-server/serve.ts"]));
  });

  it.each(jobs)("$entry ($file) bundles without them", async ({ entry, external, alias }) => {
    const { errors } = await build({
      absWorkingDir: root,
      entryPoints: [entry],
      bundle: true,
      write: false,
      platform: "node",
      format: "esm",
      target: "node22",
      external,
      alias,
      plugins: [noPackages([...external, ...Object.keys(alias)])],
      logLevel: "silent",
    }).catch((err: { errors: { text: string }[] }) => err);
    expect(errors.map((e) => e.text)).toEqual([]);
  });
});
