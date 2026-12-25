/** The offices break their lines at 69 characters. After one shorter than this, with the next word on it, the break was meant. */
const FULL_LINE = 58;
/** Something of its own begins here: "* WHAT...", "- At 5 PM", "...HEADLINE", "HAZARD...", a line set in, a table. */
const BEGINS = /^\s*(?:[*•-]\s|\.\.\.|[A-Z][A-Z /]+\.\.\.)|^\s{3,}/;
const TABLE = /\S {3,}\S/;

/** The same words, with the lines of a paragraph put together: on a phone each of them broke a second time ("continues to / be / possible"). */
export function flowing(text: string): string {
  const lines = text.replace(/\r/g, "").split("\n");
  return lines.reduce((out, line, i) => {
    const before = lines[i - 1];
    if (before == null) return line;
    const goesOn = before.trim() && line.trim() && !BEGINS.test(line) && !TABLE.test(before) && !TABLE.test(line) && before.trimEnd().length + 1 + line.trim().split(" ")[0]!.length >= FULL_LINE;
    return goesOn ? `${out.trimEnd()} ${line.trim()}` : `${out}\n${line}`;
  }, "");
}
