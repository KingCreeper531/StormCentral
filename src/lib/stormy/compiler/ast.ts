import type { Span } from "./errors";
import type { Unit } from "./units";

/** How numbers are kept in arrays. Reading one gives an i32 (small whole numbers), u32 or f64. */
export type Elem = "u8" | "i8" | "u16" | "i16" | "i32" | "u32" | "f32" | "f64";
/** What a value can be while it's worked with. */
export type Num = "i32" | "u32" | "f32" | "f64" | "bool";

export interface TypeNode extends Span {
  /** value: one number; list: `[f32]`; grid: rows and columns; sweep: radials and gates. */
  shape: "value" | "list" | "grid" | "sweep";
  num: Elem | "bool";
  unit: Unit;
  /** Written with a `?`: it can be missing. */
  maybe: boolean;
}

export type Expr = Span &
  (
    | { k: "number"; value: number; whole: boolean; unit: Unit | null }
    | { k: "bool"; value: boolean }
    | { k: "missing" }
    | { k: "name"; name: string }
    | { k: "field"; of: Expr; name: string }
    | { k: "index"; of: Expr; at: Expr[] }
    | { k: "part"; of: Expr; from: Expr | null; to: Expr | null }
    | { k: "call"; name: string; args: Expr[] }
    | { k: "unary"; op: "-" | "~" | "not"; a: Expr }
    | { k: "binary"; op: string; a: Expr; b: Expr; opSpan: Span }
    | { k: "isMissing"; a: Expr; not: boolean }
    | { k: "convert"; a: Expr; to: Unit }
    | { k: "label"; a: Expr; as: Unit }
    | { k: "otherwise"; a: Expr; b: Expr }
    | { k: "if"; cond: Expr; a: Expr; b: Expr }
    | { k: "new"; elem: TypeNode; count: Expr }
  );

export interface Range {
  from: Expr | null;
  to: Expr;
  /** `..=`: the end is part of it. */
  through: boolean;
}

/** What to do about a missing value instead of giving another one. */
export type Exit = Span & ({ k: "skip" } | { k: "stop" } | { k: "return"; values: Expr[] } | { k: "fail"; text: string });

export type Stmt = Span &
  (
    | { k: "let"; names: (Span & { name: string })[]; type: TypeNode | null; value: Expr; otherwise: Exit | null; changes: boolean }
    | { k: "sum"; name: string; type: TypeNode | null; lanes: number }
    | { k: "set"; target: Expr; op: string; value: Expr }
    | { k: "if"; cond: Expr; then: Stmt[]; else: Stmt[] }
    | { k: "ifLet"; name: string; value: Expr; then: Stmt[]; else: Stmt[] }
    | { k: "for"; name: string; range: Range; step: Expr | null; body: Stmt[] }
    | { k: "each"; name: string; range: Range; lanes: number; body: Stmt[] }
    | { k: "while"; cond: Expr | null; body: Stmt[] }
    | { k: "do"; value: Expr }
    /** A layer's rules for one gate; `out` gets the first one that's true. Only layer.ts makes this. */
    | { k: "rules"; parts: LayerTree["parts"]; quiet: Expr; out: Expr }
    | Exit
  );

export interface Param extends Span {
  name: string;
  type: TypeNode;
  /** The function writes into it. */
  out: boolean;
}

export interface Fn extends Span {
  name: string;
  nameSpan: Span;
  exported: boolean;
  params: Param[];
  returns: TypeNode[];
  body: Stmt[];
  /** The comment lines right above it. */
  doc: string;
}

export type Item =
  | (Span & { k: "const"; name: string; type: TypeNode | null; value: Expr })
  | (Span & { k: "state"; name: string; type: TypeNode | null; value: Expr })
  | (Span & { k: "table"; name: string; type: TypeNode; values: Expr[] | null; index: string; count: Expr | null; value: Expr | null })
  | ({ k: "fn" } & Fn);

/** One rule of a radar layer: the color of the gates where it's true. */
export interface Rule extends Span {
  k: "rule";
  /** The color's name; "none" paints nothing and hides what comes after. */
  color: string;
  colorSpan: Span;
  /** What the legend says, or "". */
  label: string;
  labelSpan: Span;
  where: Expr;
  /** The comment lines right above it. */
  doc: string;
}

/** A radar layer (layer.ts): its name, and what it works out for each gate, in order. */
export interface LayerTree {
  name: (Span & { text: string }) | null;
  parts: (Rule | (Stmt & { k: "let" }))[];
}
