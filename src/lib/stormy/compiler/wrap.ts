/**
 * The TypeScript file the app imports for a `.stormy` file: typed functions,
 * the WebAssembly in base64, and the plain JavaScript as real code (the
 * page's security rules don't allow making code from text).
 */
import type { Compiled } from "./compile";
import { compile } from "./compile";
import type { Signature } from "./check";
import { ARRAYS, ident } from "./js";

const camel = (name: string) => name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());

function base64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export const shapesOf = (c: Pick<Compiled, "signatures">) =>
  Object.fromEntries(c.signatures.map((s) => [s.name, { params: s.params.map(({ name, shape, num, out }) => ({ name, shape, num, out })), returns: s.returns.map((r) => r.num) }]));

function declare(s: Signature): string {
  const unit = (u: string, maybe: boolean, float: boolean) => [u && `in ${u}`, maybe && `${float ? "NaN" : "-1"} when missing`].filter(Boolean).join(", ");
  const array = (n: string) => ARRAYS[n as "f32"] + (n === "u8" ? " | Uint8ClampedArray" : "");
  const params = s.params.map((p) => `${ident(p.name)}: ${p.shape === "value" ? (p.num === "bool" ? "boolean" : "number") : `${{ list: "Input", grid: "Grid", sweep: "Sweep" }[p.shape]}<${array(p.num)}>`}`);
  const returns = s.returns.map((r) => (r.num === "bool" ? "boolean" : "number"));
  const lines = [
    ...s.doc.split("\n").filter(Boolean),
    ...s.params.flatMap((p) => {
      const more = [p.out && "written to", unit(p.unit, p.maybe, p.num[0] === "f")].filter(Boolean).join(", ");
      return more ? [`@param ${ident(p.name)} ${more}`] : [];
    }),
    ...(s.returns.some((r) => r.unit || r.maybe) ? [`@returns ${s.returns.map((r) => unit(r.unit, r.maybe, r.num[0] === "f") || "a number").join("; ")}`] : []),
  ].map((l) => l.replaceAll("*/", "* /"));
  return `${lines.length ? `  /**\n${lines.map((l) => `   * ${l}\n`).join("")}   */\n` : ""}  ${s.name}(${params.join(", ")}): ${returns.length === 0 ? "void" : returns.length === 1 ? returns[0] : `[${returns.join(", ")}]`};`;
}

export function wrap(name: string, source: string): string {
  const c = compile(source, { file: `${name}.stormy` });
  // The app would quietly run the slower JavaScript instead.
  if (!WebAssembly.validate(c.wasm)) throw new Error(`${name}.stormy: the compiler made WebAssembly that no browser takes.`);
  const type = camel(`-${name}`);
  const body = c.js.split("\n").slice(1).map((l) => (l ? `    ${l}` : l)).join("\n");
  return `// Made by \`npm run stormy\` from ${name}.stormy. Change that file, not this one.
/* eslint-disable */
// @ts-nocheck
import { program, type Grid, type Input, type Sweep } from "../runtime";

export interface ${type} {
${c.signatures.map(declare).join("\n")}
}

export const ${camel(name)} = /* @__PURE__ */ program<${type}>({
  name: ${JSON.stringify(name)},
  shapes: ${JSON.stringify(shapesOf(c))},
  messages: ${JSON.stringify(c.messages)},
  wasm: ${JSON.stringify(base64(c.wasm))},
  js: ($) => {
${body}
  },
});
`;
}
