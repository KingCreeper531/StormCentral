import fs from "node:fs";
import path from "node:path";
import { twMerge } from "tailwind-merge";
import { __unstable__loadDesignSystem as loadDesignSystem } from "tailwindcss";
import { beforeAll, describe, expect, it } from "vitest";
import { mergeClasses } from "./class-merge";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => fs.readFileSync(file, "utf8");

/** Every class in the code that Tailwind makes a style for. */
async function ourClasses(): Promise<string[]> {
  const system = await loadDesignSystem(read(path.join(ROOT, "src/app/globals.css")), {
    base: path.join(ROOT, "src/app"),
    loadStylesheet: async (id, base) => {
      const file = id === "tailwindcss" ? path.join(ROOT, "node_modules/tailwindcss/index.css") : path.resolve(base, id);
      return { path: file, base: path.dirname(file), content: read(file) };
    },
  });
  const words = new Set<string>();
  for (const file of fs.readdirSync(path.join(ROOT, "src"), { recursive: true }) as string[]) {
    if (!/\.tsx?$/.test(file) || /\.test\.|i18n\/es\//.test(file)) continue;
    // Classes with a quote in them too: content-[''].
    for (const [word] of read(path.join(ROOT, "src", file)).matchAll(/(?:[^\s"'`[]|\[[^\s\]]*\])+|[^\s"'`]+/g)) if (likely(word)) words.add(word);
  }
  const all = [...words];
  return system.candidatesToCss(all).flatMap((css, i) => (css ? all[i]! : []));
}

/** Whether it could be a class at all: asking Tailwind about every word in the code takes half a minute. */
const LIKE_A_CLASS = /^[-:!*]*[a-z@[*][-a-z0-9@:/.%!*]*$/;
const likely = (word: string) => LIKE_A_CLASS.test(word.replace(/\[[^\]]*\]/g, "").replace(/(?<=[-:])\(.*\)/g, "") || "x") && !/[:.-]$/.test(word);

/** Without what stands before it (hover:, md:): the same for both. */
const bare = (name: string) => name.replace(/^(?:(?:[^:[\]()]|\[[^\]]*\]|\([^)]*\))+:)+/, "").replace(/^!|!$/g, "");

let classes: string[];
beforeAll(async () => {
  classes = [...new Set((await ourClasses()).map(bare))];
}, 60_000);

describe("our table of classes", () => {
  it("lets the same class win as the full one, for every two of ours", () => {
    // One class of each group stands for its group: `a` and `b` are in the same when either takes the other's place.
    const groups: string[] = [];
    for (const c of classes) if (!groups.some((g) => twMerge(g, c) === c && twMerge(c, g) === g)) groups.push(c);
    const wrong = new Set<string>();
    for (const c of classes) {
      for (const g of groups) {
        for (const both of [`${g} ${c}`, `${c} ${g}`]) if (mergeClasses(both) !== twMerge(both)) wrong.add(`"${both}" should give "${twMerge(both)}"`);
      }
    }
    expect(classes.length).toBeGreaterThan(1200);
    expect(groups.length).toBeGreaterThan(140);
    expect([...wrong].slice(0, 40), "a class that isn't in the table yet: add it to src/lib/class-merge.ts").toEqual([]);
  }, 60_000);

  it("does with what stands before a class as the full one", () => {
    for (const c of ["p-2 hover:p-3 p-4 hover:p-5", "md:!p-2 md:p-3 !p-4", "text-sm/5 leading-6 text-xs", "group-hover:bg-ink bg-accent/10 group-hover:bg-line", "before:content-[''] before:p-1 before:content-none", "surface note p-1 [--a:1] [--a:2]", "*:p-1 *:p-2 data-[a=b]:p-1 data-[a=b]:p-2"]) {
      expect(mergeClasses(c)).toBe(twMerge(c));
    }
  });
});
