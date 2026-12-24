import type { Elem, Exit, Expr, Item, LayerTree, Param, Range, Stmt, TypeNode } from "./ast";
import { StormyError, type Span } from "./errors";
import { tokenize, type Token } from "./lexer";
import { over, PLAIN, power, times, UNITS, type Unit } from "./units";

/** Words with a meaning of their own. They can't name things (`to`, `by`, `as`, `out` and `sum` can: their place tells). */
const WORDS = new Set([
  "const", "table", "state", "unit", "export", "fn", "let", "var", "if", "else", "for", "each", "in", "while", "loop",
  "skip", "stop", "return", "fail", "and", "or", "not", "is", "missing", "new", "true", "false", "grid", "sweep",
]);
const ELEMS = new Set(["u8", "i8", "u16", "i16", "i32", "u32", "f32", "f64", "bool"]);

/** Binary signs from loosest to tightest. Bits bind tighter than comparisons, unlike in JavaScript. */
const LEVELS: string[][] = [["or"], ["and"], ["==", "!=", "<", "<=", ">", ">="], ["|"], ["^"], ["&"], ["<<", ">>"], ["+", "-"], ["*", "/", "//", "%"]];
const COMPARE = LEVELS[2]!;
const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "|=", "&=", "^=", "<<=", ">>="]);

/**
 * Source text to a tree. Mistakes in one statement don't hide those in the next.
 * With `layer`, the text is a radar layer: its name, rules and values go in there.
 */
export function parse(source: string, errors: StormyError[], layer?: LayerTree): Item[] {
  let tokens: Token[];
  try {
    tokens = tokenize(source);
  } catch (e) {
    if (!(e instanceof StormyError)) throw e;
    errors.push(e);
    return [];
  }
  let p = 0;
  const units = new Map<string, Unit>(UNITS);

  const peek = (n = 0) => tokens[Math.min(p + n, tokens.length - 1)]!;
  const last = () => tokens[Math.max(0, p - 1)]!;
  const is = (text: string, n = 0) => {
    const t = peek(n);
    return t.text === text && (t.kind === "sign" || t.kind === "name");
  };
  const take = (text: string) => (is(text) ? tokens[p++]! : null);
  const found = () => {
    const t = peek();
    return t.kind === "newline" ? "the line ends" : t.kind === "end" ? "the program ends" : `there's \`${t.text}\``;
  };
  const LEAVES = ["skip", "stop", "return", "fail"];
  const need = (text: string, why = "") => {
    if (is("else") && LEAVES.some((w) => is(w, 1))) fail(`\`else ${peek(1).text}\` leaves before there's a value, so it can't be a part of one.`, `Give it a line of its own: \`let x = ... else ${peek(1).text}\`.`);
    return take(text) ?? fail(`This needs \`${text}\`${why ? ` ${why}` : ""}, but ${found()}.`);
  };
  const fail = (text: string, hint = "", at: Span = peek()): never => {
    throw new StormyError(text, { pos: at.pos, end: Math.max(at.end, at.pos + 1) }, hint);
  };
  const lines = () => {
    while (peek().kind === "newline") p++;
  };
  const span = (from: Span): Span => ({ pos: from.pos, end: last().end });
  const name = (what: string): Token => {
    const t = peek();
    if (t.kind !== "name") return fail(`This needs a name for ${what}, but ${found()}.`);
    if (WORDS.has(t.text)) return fail(`\`${t.text}\` is one of Stormy's own words, so it can't name ${what}.`);
    p++;
    return t;
  };

  // ── Units and types ──
  const isUnit = (t: Token) => t.kind === "name" && (units.has(t.text) || t.text === "number");
  /** `km`, `km/s`, `1/s`, `km^2`: the `/` and `^` must touch the names. */
  const unit = (): Unit => {
    let u = PLAIN;
    if (peek().kind === "number" && peek().value === 1 && is("/", 1)) p++;
    else {
      const t = peek();
      if (!isUnit(t)) return fail(`This needs a unit, but ${found()}.`, `Units are ${[...units.keys()].join(", ")}.`);
      p++;
      u = raised(units.get(t.text) ?? PLAIN);
    }
    while ((is("/") || is("*")) && !peek().spaced && isUnit(peek(1)) && !peek(1).spaced) {
      const op = tokens[p++]!.text;
      const next = raised(units.get(tokens[p++]!.text) ?? PLAIN);
      u = op === "/" ? over(u, next) : times(u, next);
    }
    return u;
  };
  const raised = (u: Unit): Unit => {
    if (!is("^") || peek().spaced || peek(1).kind !== "number") return u;
    p++;
    return power(u, tokens[p++]!.value);
  };
  /** The number part of a type: `f32 kt?`, `kt` (an f64), `i32`. */
  const scalar = (): TypeNode => {
    const from = peek();
    let num: Elem | "bool" = "f64";
    let u = PLAIN;
    if (ELEMS.has(from.text)) {
      p++;
      num = from.text as Elem | "bool";
      if (isUnit(peek()) || (peek().value === 1 && is("/", 1))) u = unit();
    } else if (isUnit(from) || (from.kind === "number" && from.value === 1)) u = unit();
    else return fail(`This needs a type, but ${found()}.`, "A type is a number like `f32` or `i32`, with a unit if it has one (`f32 kt`), and `?` when it can be missing.");
    const maybe = !!take("?");
    if (maybe && isUnit(peek())) return fail("The `?` goes last.", `Write \`${num} ${peek().text}?\`.`);
    return { ...span(from), shape: "value", num, unit: u, maybe };
  };
  const type = (): TypeNode => {
    const from = peek();
    const shape = take("grid") ? "grid" : take("sweep") ? "sweep" : is("[") ? "list" : "value";
    if (shape === "value") return scalar();
    need("[", `after \`${shape}\``);
    const inner = scalar();
    need("]", "after the type inside");
    return { ...inner, ...span(from), shape };
  };

  // ── Expressions ──
  const expr = (): Expr => {
    const from = peek();
    let a = binary(0);
    while (is("else") && !LEAVES.some((w) => is(w, 1)) && !is("{", 1)) {
      p++;
      const b = binary(0);
      a = { ...span(from), k: "otherwise", a, b };
    }
    return a;
  };
  const binary = (level: number): Expr => {
    if (level === LEVELS.length) return unary();
    if (level === 2 && is("not")) {
      const from = tokens[p++]!;
      const a = binary(2);
      return { ...span(from), k: "unary", op: "not", a };
    }
    const from = peek();
    let a = binary(level + 1);
    for (;;) {
      if (level === 2 && is("is")) {
        p++;
        const not = !!take("not");
        need("missing", "after `is`");
        a = { ...span(from), k: "isMissing", a, not };
        continue;
      }
      const op = LEVELS[level]!.find((s) => is(s));
      if (!op) return a;
      const opSpan = tokens[p++]!;
      const b = binary(level + 1);
      a = { ...span(from), k: "binary", op, a, b, opSpan };
      if (level === 2 && COMPARE.some((s) => is(s))) fail("Stormy compares two things at a time.", "Join them with `and`: `a < b and b < c`.");
    }
  };
  const unary = (): Expr => {
    const from = peek();
    if (take("-")) {
      const a = unary();
      if (a.k === "number") return { ...a, ...span(from), value: -a.value };
      return { ...span(from), k: "unary", op: "-", a };
    }
    if (take("~")) {
      const a = unary();
      return { ...span(from), k: "unary", op: "~", a };
    }
    return postfix();
  };
  const postfix = (): Expr => {
    const from = peek();
    let a = primary();
    for (;;) {
      if (is("[")) {
        p++;
        if (take("..")) {
          const to = expr();
          need("]");
          a = { ...span(from), k: "part", of: a, from: null, to };
          continue;
        }
        const first = expr();
        if (take("..")) {
          const to = is("]") ? null : expr();
          need("]");
          a = { ...span(from), k: "part", of: a, from: first, to };
          continue;
        }
        const at = [first];
        while (take(",")) at.push(expr());
        need("]", "to close the `[`");
        a = { ...span(from), k: "index", of: a, at };
      } else if (is(".")) {
        p++;
        const t = peek();
        if (t.kind !== "name") fail(`This needs a name after the dot, but ${found()}.`);
        p++;
        a = { ...span(from), k: "field", of: a, name: t.text };
      } else if (is("to")) {
        p++;
        const to = unit();
        a = { ...span(from), k: "convert", a, to };
      } else if (is("as")) {
        p++;
        const as = unit();
        a = { ...span(from), k: "label", a, as };
      } else return a;
    }
  };
  const primary = (): Expr => {
    const t = peek();
    if (t.kind === "number") {
      p++;
      const next = peek();
      const hasUnit = next.kind === "name" && units.has(next.text) && !is("(", 1) && !WORDS.has(next.text);
      return { ...span(t), k: "number", value: t.value, whole: t.whole, unit: hasUnit ? unit() : null, end: last().end };
    }
    if (take("(")) {
      const e = expr();
      need(")", "to close the `(`");
      return { ...e, ...span(t) };
    }
    if (take("true") || take("false")) return { ...span(t), k: "bool", value: t.text === "true" };
    if (take("missing")) return { ...span(t), k: "missing" };
    if (take("if")) {
      const cond = expr();
      need("{");
      lines();
      const a = expr();
      lines();
      need("}");
      lines();
      need("else", "with the other value");
      if (is("if")) {
        const b = primary();
        return { ...span(t), k: "if", cond, a, b };
      }
      need("{");
      lines();
      const b = expr();
      lines();
      need("}");
      return { ...span(t), k: "if", cond, a, b };
    }
    if (take("new")) {
      const elem = scalar();
      need("[", "and how many");
      const count = expr();
      need("]");
      return { ...span(t), k: "new", elem, count };
    }
    if (t.kind === "name" && (is("(", 1) || ((t.text === "grid" || t.text === "sweep") && is("(", 1)))) {
      if (WORDS.has(t.text) && t.text !== "grid" && t.text !== "sweep") fail(`\`${t.text}\` is one of Stormy's own words, not a function.`);
      p += 2;
      const args: Expr[] = [];
      while (!is(")")) {
        args.push(expr());
        if (!take(",")) break;
      }
      need(")", "to close the call");
      return { ...span(t), k: "call", name: t.text, args };
    }
    if (t.kind === "name" && !WORDS.has(t.text)) {
      p++;
      return { ...span(t), k: "name", name: t.text };
    }
    if (t.kind === "text") fail("Text only goes after `fail`. Stormy works with numbers.");
    return fail(`This needs a value, but ${found()}.`);
  };

  // ── Statements ──
  const block = (): Stmt[] => {
    need("{");
    const out: Stmt[] = [];
    for (;;) {
      lines();
      if (take("}")) return out;
      if (peek().kind === "end") fail("A `{` is never closed.", "Add the missing `}`.");
      const start = p;
      try {
        out.push(statement());
        if (!is("}") && peek().kind !== "newline" && peek().kind !== "end") fail(`Stormy didn't expect \`${peek().text}\` here.`, "Each statement goes on its own line.");
      } catch (e) {
        if (!(e instanceof StormyError)) throw e;
        errors.push(e);
        recover(start);
      }
    }
  };
  /** Past the broken statement: to the next line at the same depth of braces. */
  const recover = (start: number) => {
    let depth = 0;
    for (let i = start; i < p; i++) depth += tokens[i]!.text === "{" ? 1 : tokens[i]!.text === "}" ? -1 : 0;
    while (peek().kind !== "end") {
      if (is("{")) depth++;
      if (is("}")) {
        if (depth <= 0) return;
        depth--;
      }
      if (peek().kind === "newline" && depth <= 0) return;
      p++;
    }
  };
  const range = (): Range => {
    const a = expr();
    if (take("..=")) return { from: a, to: expr(), through: true };
    if (take("..")) return { from: a, to: expr(), through: false };
    return { from: null, to: a, through: false };
  };
  const exit = (): Exit | null => {
    const t = peek();
    if (take("skip")) return { ...span(t), k: "skip" };
    if (take("stop")) return { ...span(t), k: "stop" };
    if (take("return")) {
      const values: Expr[] = [];
      if (peek().kind !== "newline" && !is("}")) do values.push(expr()); while (take(","));
      return { ...span(t), k: "return", values };
    }
    if (take("fail")) {
      const text = peek();
      if (text.kind !== "text") fail('`fail` needs a message: `fail "the file is cut off"`.');
      p++;
      return { ...span(t), k: "fail", text: text.text.slice(1, -1) };
    }
    return null;
  };
  /** After `by`: how many at a time. */
  const lanes = (allowed: number[]): number => {
    if (!take("by")) return 0;
    const t = peek();
    if (t.kind !== "number" || !allowed.includes(t.value)) fail(`Lanes come in ${allowed.join(", ")}.`);
    p++;
    return t.value;
  };
  const orElse = (): Stmt[] => {
    const back = p;
    lines();
    if (!take("else")) {
      p = back;
      return [];
    }
    return is("if") ? [statement()] : block();
  };
  const statement = (): Stmt => {
    const t = peek();
    const out = exit();
    if (out) return out;
    if (take("let") || take("var")) {
      const changes = t.text === "var";
      const names = [name("a value")];
      while (take(",")) names.push(name("a value"));
      const ty = take(":") ? type() : null;
      need("=", "and a value");
      const value = expr();
      const otherwise = take("else") ? (exit() ?? fail("After `else` goes another value, or `skip`, `stop`, `return` or `fail`.")) : null;
      return { ...span(t), k: "let", names: names.map((n) => ({ name: n.text, pos: n.pos, end: n.end })), type: ty, value, otherwise, changes };
    }
    if (is("sum") && peek(1).kind === "name" && take("sum")) {
      const n = name("a sum").text;
      const ty = take(":") ? scalar() : null;
      const l = lanes([4, 8, 16]);
      return { ...span(t), k: "sum", name: n, type: ty, lanes: l || 8 };
    }
    if (take("if")) {
      if (take("let")) {
        const n = name("the value").text;
        need("=");
        const value = expr();
        const then = block();
        return { k: "ifLet", name: n, value, then, else: orElse(), ...span(t) };
      }
      const cond = expr();
      const then = block();
      return { k: "if", cond, then, else: orElse(), ...span(t) };
    }
    if (take("for")) {
      const n = name("the counter").text;
      need("in", "and a range, like `0..n`");
      const r = range();
      const step = take("by") ? expr() : null;
      return { k: "for", name: n, range: r, step, body: block(), ...span(t) };
    }
    if (take("each")) {
      const n = name("the counter").text;
      need("in", "and a range, like `0..n`");
      const r = range();
      const l = lanes([4, 8, 16]);
      return { k: "each", name: n, range: r, lanes: l, body: block(), ...span(t) };
    }
    if (take("while")) {
      const cond = expr();
      return { k: "while", cond, body: block(), ...span(t) };
    }
    if (take("loop")) return { k: "while", cond: null, body: block(), ...span(t) };
    const target = expr();
    const op = peek();
    if (op.kind === "sign" && ASSIGN.has(op.text)) {
      p++;
      const value = expr();
      if (target.k !== "name" && target.k !== "index") fail("Only a name or a place in an array can be changed.", "", target);
      return { ...span(t), k: "set", target, op: op.text.slice(0, -1), value };
    }
    if (target.k === "name" && peek().kind === "name") fail(`Stormy doesn't know the word \`${target.name}\` here.`, target.name === "set" || target.name === "const" ? "Write `let`." : "", target);
    return { ...span(t), k: "do", value: target };
  };

  // ── The top of the file ──
  /** The comment lines right above a character. */
  const docAbove = (pos: number): string => {
    const above = source.slice(0, pos).split("\n").slice(0, -1);
    const out: string[] = [];
    while (above.length && /^\s*#/.test(above.at(-1)!)) out.unshift(above.pop()!.replace(/^\s*#+ ?/, ""));
    return out.join("\n");
  };
  /** Text in quotes, without them. */
  const quoted = (): Span & { text: string } => {
    const t = tokens[p++]!;
    return { text: t.text.slice(1, -1), pos: t.pos, end: t.end };
  };
  /** What only a radar layer has. True when there was some. */
  const layerItem = (into: LayerTree): boolean => {
    const t = peek();
    if (take("layer")) {
      if (into.name) fail("This layer has a name already.", "One file is one layer.", t);
      if (peek().kind !== "text") fail(`This needs the layer's name in quotes, but ${found()}.`, 'Like `layer "Heavy rain"`.');
      into.name = quoted();
      return true;
    }
    if (take("color")) {
      const color = peek();
      if (color.kind !== "name" || is("where")) fail(`This needs a color, but ${found()}.`, "Like `color pink where rain > 50 dBZ`.");
      p++;
      const none = { text: "", pos: color.end, end: color.end };
      const label = peek().kind === "text" ? quoted() : none;
      // The condition may start on the next line.
      const back = p;
      lines();
      if (!is("where")) p = back;
      need("where", "and when");
      const where = expr();
      into.parts.push({ k: "rule", color: color.text, colorSpan: { pos: color.pos, end: color.end }, label: label.text, labelSpan: { pos: label.pos, end: label.end }, where, doc: docAbove(t.pos), ...span(t) });
      return true;
    }
    if (is("let")) {
      const s = statement() as Stmt & { k: "let" };
      if (s.otherwise) fail("A layer has nothing to skip here: it works out one gate at a time.", "Give another value after `else`, or leave it out.", s.otherwise);
      into.parts.push(s);
      return true;
    }
    if (is("var")) fail("At the top of a layer nothing changes.", "Use `let`.");
    const other = ["export", "state", "table", "if", "for", "each", "while", "loop"].find((w) => is(w));
    if (other) fail(`\`${other}\` has no place at the top of a layer.`, "A layer has `layer`, `color`, `let`, `const`, `unit` and `fn`.");
    return false;
  };
  const item = (): Item | null => {
    const t = peek();
    if (layer && layerItem(layer)) return null;
    if (take("unit")) {
      const n = name("a unit");
      need("=", "and what it is, like `unit gate = 250 m`");
      const num = peek().kind === "number" ? tokens[p++]!.value : 1;
      const of = unit();
      if (units.has(n.text)) fail(`There's already a unit called \`${n.text}\`.`, "", n);
      units.set(n.text, { name: n.text, num: num * of.num, den: of.den, dims: of.dims });
      return null;
    }
    if (take("const") || take("state")) {
      const n = name("it").text;
      const ty = take(":") ? scalar() : null;
      need("=", "and a value");
      return { k: t.text as "const" | "state", name: n, type: ty, value: expr(), ...span(t) };
    }
    if (take("table")) {
      const n = name("a table").text;
      if (take("[")) {
        const index = name("the counter").text;
        need("in", "and how many");
        const count = expr();
        need("]");
        need(":", "and a type");
        const ty = scalar();
        need("=", "and the value of each");
        lines();
        return { k: "table", name: n, type: ty, values: null, index, count, value: expr(), ...span(t) };
      }
      need(":", "and a type");
      const ty = scalar();
      need("=", "and its values in `[ ]`");
      need("[");
      const values: Expr[] = [];
      while (!is("]")) {
        values.push(expr());
        if (!take(",")) break;
      }
      need("]");
      return { k: "table", name: n, type: ty, values, index: "", count: null, value: null, ...span(t) };
    }
    const exported = !!take("export");
    if (take("fn")) {
      const n = name("a function");
      need("(");
      const params: Param[] = [];
      while (!is(")")) {
        const from = peek();
        const out = !is(":", 1) && !!take("out");
        const pn = name("an input").text;
        need(":", "and a type");
        const ty = type();
        params.push({ ...span(from), name: pn, type: ty, out });
        if (!take(",")) break;
      }
      need(")", "after the inputs");
      const returns: TypeNode[] = [];
      if (take("->")) {
        if (take("(")) {
          do returns.push(scalar()); while (take(","));
          need(")");
        } else returns.push(scalar());
      }
      const body = block();
      return { k: "fn", name: n.text, nameSpan: { pos: n.pos, end: n.end }, exported, params, returns, body, doc: docAbove(t.pos), ...span(t) };
    }
    return fail(exported ? "`export` goes before `fn`." : `Stormy didn't expect \`${t.text}\` here.`, exported ? "" : layer ? "A layer has `layer`, `color`, `let`, `const`, `unit` and `fn`." : "At the top of a file go `const`, `table`, `state`, `unit` and `fn`.");
  };

  const items: Item[] = [];
  for (;;) {
    lines();
    if (peek().kind === "end") return items;
    const start = p;
    try {
      const it = item();
      if (it) items.push(it);
      if (peek().kind !== "newline" && peek().kind !== "end") fail(`Stormy didn't expect \`${peek().text}\` here.`, "It belongs on its own line.");
    } catch (e) {
      if (!(e instanceof StormyError)) throw e;
      errors.push(e);
      recover(start);
      if (is("}")) p++;
      if (p === start) p++;
    }
  }
}
