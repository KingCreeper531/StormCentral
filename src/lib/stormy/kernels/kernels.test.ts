import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { wrap } from "../compiler/wrap";

const folder = path.join(process.cwd(), "src/lib/stormy/kernels");
const names = readdirSync(folder).filter((f) => f.endsWith(".stormy")).map((f) => path.basename(f, ".stormy"));

describe("the app's Stormy programs", () => {
  it.each(names)("%s.ts is what the compiler makes of its source today", { timeout: 60_000 }, (name) => {
    const made = wrap(name, readFileSync(path.join(folder, `${name}.stormy`), "utf8"));
    const kept = readFileSync(path.join(folder, `${name}.ts`), "utf8");
    // Not `toBe`, which would print both files.
    expect(made === kept, `${name}.ts is out of date: run \`npm run stormy\` and commit it`).toBe(true);
  });
});
