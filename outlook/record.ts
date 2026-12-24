/**
 * What is kept of every outlook, so that it can be judged later by the rules in RECORD.md. A square takes a character or
 * two: a big day's 24 outlooks come to some 60 KB.
 */
import { createHash } from "node:crypto";
import type { Formula } from "../src/lib/auto-outlook/fields";
import type { AutoOutlook } from "../src/lib/auto-outlook/types";
import type { Written } from "./write";

/** Raise it with any change to what's drawn that the formula's files don't show: fields.ts, areas.ts, write.ts, load.ts. */
const CODE = 1;

const HOUR = 3_600_000;
const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Squares in rows: how far on the next stretch begins and how long it is, "2ls.5,8b.7". */
export function packSquares(squares: readonly number[]): string {
  const sorted = [...squares].sort((a, b) => a - b);
  const out: string[] = [];
  let end = 0;
  for (let i = 0; i < sorted.length; ) {
    let n = 1;
    while (sorted[i + n] === sorted[i]! + n) n++;
    out.push(`${(sorted[i]! - end).toString(36)}.${n.toString(36)}`);
    end = sorted[i]! + n;
    i += n;
  }
  return out.join(",");
}

export function unpackSquares(packed: string): number[] {
  const out: number[] = [];
  let at = 0;
  for (const part of packed ? packed.split(",") : []) {
    const [skip, n] = part.split(".").map((x) => parseInt(x, 36)) as [number, number];
    if (!(skip >= 0 && n > 0)) throw new Error("Squares that can't be read");
    at += skip;
    for (let i = 0; i < n; i++) out.push(at++);
  }
  return out;
}

/** Chances in steps of 1/63, a character each. */
export const packChances = (chances: readonly number[]) => chances.map((c) => DIGITS[Math.round(Math.min(1, Math.max(0, c)) * 63)]!).join("");
export const unpackChances = (packed: string) => [...packed].map((c) => DIGITS.indexOf(c) / 63);

export interface Kept {
  v: 1;
  run: string;
  made: string;
  formula: string;
  /** The formula's correction for one place (fields.ts, placeChance), so that an old version is counted with its own. */
  place?: Formula["place"];
  areas: {
    squares: string;
    /** The formula's own chance for each square, in the order of their numbers; what the text says for a place is worked out from it. */
    chances: string;
    chance: AutoOutlook["areas"][number]["chance"];
    balloon: AutoOutlook["areas"][number]["balloon"];
  }[];
  /** The simple rule's areas. */
  simple: string[];
}

/** Which formula drew it: the code's number and a print of its files. */
export const formulaName = (...files: (string | Uint8Array)[]) => `${CODE}-${files.reduce((h, f) => h.update(f), createHash("sha256")).digest("hex").slice(0, 10)}`;

/** Only the areas that went out: `outlook.areas` are the first of `written.squares`. */
export function toKeep(outlook: AutoOutlook, written: Pick<Written, "squares" | "chance" | "simple">, formula: string, place?: Formula["place"]): Kept {
  return {
    v: 1,
    run: outlook.run,
    made: outlook.made,
    formula,
    place,
    areas: outlook.areas.map((a, i) => {
      const own = [...written.squares[i]!].sort((x, y) => x - y);
      return { squares: packSquares(own), chances: packChances(own.map((s) => written.chance.any[s]!)), chance: a.chance, balloon: a.balloon };
    }),
    simple: written.simple.map(packSquares),
  };
}

/** Why an hour has no outlook, as far as the job itself knows: nothing to work with at NOAA, or something of ours broke. */
export interface Missing {
  v: 1;
  run: string;
  why: "data" | "code";
}

/** Its place on the branch: the day from 12 to 12 UTC, then the run. */
export function fileFor(run: string, missing = false): string {
  const day = new Date(Date.parse(run) - 12 * HOUR).toISOString().slice(0, 10);
  return `outlooks/${day}/${run.slice(0, 13)}${missing ? ".missing" : ""}.json`;
}
