import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIFEBOAT } from "../../lifeboat/words";
import { ES } from "./es";

/** English on a Spanish page: words asked for that have no Spanish, and words written into a page without being asked for. */
const FILES = (readdirSync("src", { recursive: true }) as string[]).map((f) => `src/${f.replace(/\\/g, "/")}`).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|\/i18n\//.test(f));
const STRING = String.raw`"((?:[^"\\\n]|\\.)*)"`;
const at = (file: string, text: string, i: number) => `${file}:${text.slice(0, i).split("\n").length}`;
const has = (key: string) => key in ES || key in LIFEBOAT;

/** Names, addresses, and what a page reads the same in every language. */
const SAME = /^(Storm Central|Environment and Climate Change Canada|Google Cloud|National Water Prediction Service|Iowa Environmental Mesonet|https?:.*|youtube\.com.*)$/;

describe("English left over in Spanish", () => {
  it("isn't in what the app asks to be translated", () => {
    expect(FILES.length).toBeGreaterThan(500);
    const missing: string[] = [];
    const calls = new RegExp(String.raw`\bt\(\s*${STRING}|\bt\.plural\([^"]*?,\s*${STRING},\s*${STRING}|<T>([^<{]+)</T>`, "g");
    for (const file of FILES) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(calls))
        for (const s of m.slice(1)) {
          if (s === undefined) continue;
          const key = m[4] === undefined ? (JSON.parse(`"${s}"`) as string) : s.trim().replace(/\s+/g, " ").replace(/&apos;/g, "'");
          // "{first}, {then}" has no words in it.
          if (/[a-z]{2}/.test(key.replace(/\{\w+\}/g, "")) && !SAME.test(key) && !has(key)) missing.push(`${at(file, text, m.index)} ${key}`);
        }
    }
    expect(missing).toEqual([]);
  });

  it("isn't written into a page past the translation", () => {
    const bare: string[] = [];
    const written = /\s(?:aria-label|title|placeholder|alt|label)="([^"{}]*[a-z]{3}[^"]*)"|>\s*([A-Z][a-z]+(?: [\w,.'’]+)+)\s*<\//g;
    for (const file of FILES.filter((f) => f.endsWith(".tsx"))) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(written)) {
        const words = (m[1] ?? m[2])!;
        // English that says it is, with the Spanish beside it (app/layout).
        if (/<span lang="en"$/.test(text.slice(0, m.index)) && /^[^\n]*\n\s*<span lang="es">/.test(text.slice(m.index))) continue;
        // <T>Weather news</T>, and parts that translate what they are given by a name it has Spanish for.
        if (!SAME.test(words) && !has(words)) bare.push(`${at(file, text, m.index)} ${words}`);
      }
    }
    expect(bare).toEqual([]);
  });

  it("isn't in the title of a page (es/title.ts)", () => {
    const titles = FILES.filter((f) => /^src\/app\/.*(page|layout)\.tsx$/.test(f)).flatMap((f) => [...readFileSync(f, "utf8").matchAll(/metadata: Metadata = \{\s*title: "([^"]+)"/g)].map((m) => m[1]!));
    expect(titles.length).toBeGreaterThan(15);
    expect(titles.filter((x) => !has(x))).toEqual([]);
    const home = /const TITLE = "([^"]+)"/.exec(readFileSync("src/app/layout.tsx", "utf8"))?.[1];
    expect(home && has(home)).toBe(true);
  });
});
