/** A piece of the source: from one character to another (not included). */
export interface Span {
  pos: number;
  end: number;
}

/** Something wrong in a Stormy program, said in plain words, with the place it belongs to. */
export class StormyError extends Error {
  constructor(
    /** What is wrong. */
    readonly text: string,
    readonly span: Span,
    /** What to write instead, when there's a good guess. */
    readonly hint = "",
  ) {
    super(hint ? `${text} ${hint}` : text);
    this.name = "StormyError";
  }
}

/** Every mistake found in one go (the compiler carries on after the first). */
export class StormyErrors extends Error {
  constructor(
    readonly errors: StormyError[],
    source: string,
    file: string,
  ) {
    super(errors.map((e) => explain(e, source, file)).join("\n\n"));
    this.name = "StormyErrors";
  }
}

/** Line and column (both from 1) of a character in the source. */
export function lineCol(source: string, pos: number): { line: number; col: number } {
  let line = 1;
  let start = 0;
  for (let i = source.indexOf("\n"); i >= 0 && i < pos; i = source.indexOf("\n", i + 1)) {
    line++;
    start = i + 1;
  }
  return { line, col: pos - start + 1 };
}

/**
 * An error as people read it:
 *
 *     gusts.stormy, line 3:
 *       let gust = wind + 5 mps
 *                  ^^^^^^^^^^^^
 *     This adds kt to mps. Turn one into the other first: `5 mps to kt`.
 */
export function explain(e: StormyError, source: string, file: string): string {
  const { line, col } = lineCol(source, e.span.pos);
  const text = source.split("\n")[line - 1] ?? "";
  const lead = text.length - text.trimStart().length;
  const width = Math.max(1, Math.min(e.span.end - e.span.pos, text.length - col + 1));
  return `${file}, line ${line}:\n  ${text.trim()}\n  ${" ".repeat(Math.max(0, col - 1 - lead))}${"^".repeat(width)}\n${e.message}`;
}
