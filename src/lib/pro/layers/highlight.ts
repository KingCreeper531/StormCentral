/**
 * A layer's code taken apart for its colors in the editor. Only for looks: the
 * compiler, which stays out of the page, decides what it means.
 */
import { CODE_READS, isLayerColor, type LayerColor } from "./model";

export type TokenKind = "word" | "read" | "color" | "number" | "unit" | "text" | "note" | "call";
export interface Token {
  text: string;
  /** Null: nothing special, like spaces and signs. */
  kind: TokenKind | null;
}

const WORDS = new Set([
  ..."layer color where none const unit fn let var if else for in while loop skip stop return and or not is missing true false to".split(" "),
  ..."i32 u32 f32 f64 bool".split(" "),
]);
const UNITS = new Set("dBZ dB kt mph kmh mps km mi nmi m ft s ms min h deg rad percent".split(" "));
const PIECES = /(#[^\n]*)|("[^"\n]*"?)|(\d+(?:\.\d+)?)|([A-Za-z_]\w*)|([^\w"#]+)/g;

export function tokens(code: string): Token[] {
  const out: Token[] = [];
  for (const m of code.matchAll(PIECES)) {
    const text = m[0];
    const after = code[m.index + text.length];
    const kind: TokenKind | null = m[1]
      ? "note"
      : m[2]
        ? "text"
        : m[3]
          ? "number"
          : !m[4]
            ? null
            : Object.hasOwn(CODE_READS, text)
              ? "read"
              : isLayerColor(text)
                ? "color"
                : WORDS.has(text)
                  ? "word"
                  : UNITS.has(text)
                    ? "unit"
                    : after === "("
                      ? "call"
                      : null;
    out.push({ text, kind });
  }
  return out;
}

/** The same by lines, for an editor that draws each line by itself. Always at least one. */
export function lines(code: string): Token[][] {
  const out: Token[][] = [[]];
  for (const { text, kind } of tokens(code)) {
    text.split("\n").forEach((part, i) => {
      if (i) out.push([]);
      if (part) out.at(-1)!.push({ text: part, kind });
    });
  }
  return out;
}

/** The colors that a layer's rules give, in their order: for a list, without reading the code. */
export function colorsIn(code: string): LayerColor[] {
  const found = [...code.replace(/#[^\n]*|"[^"\n]*"/g, "").matchAll(/^[ ]*color[ ]+([a-z]+)\b/gm)].map((m) => m[1]!);
  return [...new Set(found.filter(isLayerColor))];
}
