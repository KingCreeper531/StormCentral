import { StormyError, type Span } from "./errors";

export type TokenKind = "name" | "number" | "text" | "sign" | "newline" | "end";

export interface Token extends Span {
  kind: TokenKind;
  text: string;
  /** A number's value. */
  value: number;
  /** A number written without a decimal point or exponent. */
  whole: boolean;
  /** White space right before it (a unit's `/` sticks to its names: `5 km/s`, but `5 km / s` divides by s). */
  spaced: boolean;
}

/** Longest first, so `..=` isn't read as `..` and `=`. */
const SIGNS = ["..=", "<<=", ">>=", "->", "..", "//", "<<", ">>", "<=", ">=", "==", "!=", "+=", "-=", "*=", "/=", "|=", "&=", "^=", "(", ")", "[", "]", "{", "}", ",", ":", "?", ".", "+", "-", "*", "/", "%", "=", "<", ">", "&", "|", "^", "~"];

/** Signs after which a line goes on: `a +` at the end of a line isn't finished. */
const CARRIES_ON = new Set(["+", "-", "*", "/", "//", "%", "=", "==", "!=", "<", "<=", ">", ">=", "&", "|", "^", "<<", ">>", ",", "->", ".", "..", "..=", "+=", "-=", "*=", "/=", "|=", "&=", "^=", "<<=", ">>="]);
const CARRIES_ON_NAMES = new Set(["and", "or", "not"]);

export function tokenize(source: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  let spaced = true;
  /** Open round and square brackets: a line break inside them means nothing. */
  let depth = 0;
  const push = (kind: TokenKind, pos: number, end: number, value = 0, whole = false) => {
    out.push({ kind, text: source.slice(pos, end), pos, end, value, whole, spaced });
    spaced = false;
  };
  while (i < source.length) {
    const c = source[i]!;
    if (c === "\n") {
      const last = out.at(-1);
      const goesOn = !last || last.kind === "newline" || (last.kind === "sign" && CARRIES_ON.has(last.text)) || (last.kind === "name" && CARRIES_ON_NAMES.has(last.text));
      if (!depth && !goesOn) push("newline", i, i + 1);
      i++;
      spaced = true;
      continue;
    }
    if (c === " " || c === "\t" || c === "\r") {
      i++;
      spaced = true;
      continue;
    }
    if (c === "#") {
      while (i < source.length && source[i] !== "\n") i++;
      continue;
    }
    const start = i;
    if (/[A-Za-z_]/.test(c)) {
      while (i < source.length && /[A-Za-z0-9_]/.test(source[i]!)) i++;
      push("name", start, i);
      continue;
    }
    if (/[0-9]/.test(c)) {
      const m = /^(0[xX][0-9a-fA-F_]+|0[bB][01_]+|[0-9][0-9_]*(\.[0-9][0-9_]*)?([eE][+-]?[0-9]+)?)/.exec(source.slice(i))!;
      i += m[0].length;
      const value = Number(m[0].replaceAll("_", ""));
      if (Number.isNaN(value) || /[A-Za-z0-9_]/.test(source[i] ?? "")) {
        while (/[A-Za-z0-9_]/.test(source[i] ?? "")) i++;
        throw new StormyError(`\`${source.slice(start, i)}\` isn't a number.`, { pos: start, end: i }, "A unit goes after a space: `5 km`.");
      }
      push("number", start, i, value, !m[2] && !m[3]);
      continue;
    }
    if (c === '"') {
      i++;
      while (i < source.length && source[i] !== '"' && source[i] !== "\n") i++;
      if (source[i] !== '"') throw new StormyError("This text has no closing quote.", { pos: start, end: i });
      i++;
      push("text", start, i);
      continue;
    }
    const sign = SIGNS.find((s) => source.startsWith(s, i));
    if (!sign) throw new StormyError(`Stormy doesn't know the sign \`${c}\`.`, { pos: i, end: i + 1 }, c === ";" ? "A new line ends a statement." : c === "!" ? "Write `not`." : "");
    i += sign.length;
    if (sign === "(" || sign === "[") depth++;
    if ((sign === ")" || sign === "]") && depth) depth--;
    push("sign", start, i);
  }
  if (out.length && out.at(-1)!.kind !== "newline") push("newline", source.length, source.length);
  push("end", source.length, source.length);
  return out;
}
