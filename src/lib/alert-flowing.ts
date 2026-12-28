/** The offices break their lines at 69 characters. After one shorter than this, with the next word on it, the break was meant. */
const FULL_LINE = 58;
/** Something of its own begins here: "* WHAT...", "- At 5 PM", "...HEADLINE", "HAZARD...", a line set in, a table. */
const BEGINS = /^\s*(?:[*•-]\s|\.\.\.|[A-Z][A-Z /]+\.\.\.)|^\s{3,}/;
/** "life-" and "threatening" on the next line are one word; "3-" and "to 4-foot" aren't. */
const PARTED = /\p{L}-\s*$/u;
const WORD_GOES_ON = /^\s*(?!(?:to|and|or)\b)\p{Ll}/u;
const TABLE = /\S {3,}\S/;

/** The same words, with the lines of a paragraph put together: on a phone each of them broke a second time ("continues to / be / possible"). */
export function flowing(text: string): string {
  const lines = text.replace(/\r/g, "").split("\n");
  return lines.reduce((out, line, i) => {
    const before = lines[i - 1];
    if (before == null) return line;
    const parted = PARTED.test(before) && WORD_GOES_ON.test(line);
    const goesOn = before.trim() && line.trim() && !BEGINS.test(line) && !TABLE.test(before) && !TABLE.test(line) && (parted || before.trimEnd().length + 1 + line.trim().split(" ")[0]!.length >= FULL_LINE);
    return goesOn ? `${out.trimEnd()}${parted ? "" : " "}${line.trim()}` : `${out}\n${line}`;
  }, "");
}
