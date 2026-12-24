/** A GRIB file's index (.idx): which bytes hold which field. */

export type Range = readonly [from: number, to: number];

/** The byte ranges of all fields, by their line from the name on. The last one's end isn't in the index, so it is left out. */
export function readIndex(text: string): Map<string, Range> {
  const out = new Map<string, Range>();
  let before: { line: string; from: number } | null = null;
  for (const row of text.split("\n")) {
    const m = /^\d+:(\d+):d=\d+:(.*)$/.exec(row.trim());
    if (!m) continue;
    const from = Number(m[1]);
    if (before && !out.has(before.line)) out.set(before.line, [before.from, from - 1]);
    before = { line: m[2]!, from };
  }
  return out;
}
