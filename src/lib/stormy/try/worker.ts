/**
 * "Try it" on the website's Stormy page (scripts/code-site/try.js): compiles a program and runs its last exported function that
 * takes only numbers, or lists of one number each. A bundle of this is website/code-try.js (`npm run code:try`).
 */
import type { Signature } from "../compiler/check";
import { compile } from "../compiler/compile";
import { shapesOf } from "../compiler/wrap";
import { type Numbers, program } from "../runtime";

export interface Ask {
  source: string;
  values: Record<string, number>;
}
export type Answer =
  | { error: string; params?: Param[] }
  | { need: true; params: Param[] }
  | { name: string; params: Param[]; results: { name: string; unit: string; value: number | boolean | null }[] };
interface Param {
  name: string;
  unit: string;
}

const LISTS = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, i32: Int32Array, u32: Uint32Array, f32: Float32Array, f64: Float64Array } as const;
/** A longer text than this isn't something typed here. */
const LONGEST = 100_000;

const simple = (s: Signature) => s.params.every((p) => p.shape === "value" || p.shape === "list");

export function answer({ source, values }: Ask): Answer {
  if (source.length > LONGEST) return { error: "This program is too long to try here." };
  let made: ReturnType<typeof compile>;
  try {
    made = compile(source, { file: "your program" });
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  const fn = made.signatures.filter(simple).at(-1);
  if (!fn) return { error: "There's no function to try. Write `export fn` in front of one that takes numbers." };
  const params = fn.params.filter((p) => !p.out).map(({ name, unit }) => ({ name, unit }));
  if (params.some((p) => !Number.isFinite(values[p.name]))) return { need: true, params };
  try {
    const job = program<Record<string, (...args: unknown[]) => unknown>>({
      name: "your program",
      shapes: shapesOf(made),
      messages: made.messages,
      wasm: btoa(Array.from(made.wasm, (b) => String.fromCharCode(b)).join("")),
      js: () => {
        throw new Error("This browser can't run it.");
      },
    });
    const results = job.run((it) => {
      const args = fn.params.map((p) => {
        const x = p.out ? 0 : values[p.name]!;
        if (p.shape === "value") return p.num === "bool" ? x !== 0 : x;
        return new LISTS[p.num as keyof typeof LISTS]([x]) as Numbers;
      });
      const back = it[fn.name]!(...args);
      const missing = (v: number | boolean, maybe: boolean, num: string) => maybe && (Number.isNaN(v) || (num[0] !== "f" && v === -1));
      const given = (fn.returns.length > 1 ? (back as (number | boolean)[]) : fn.returns.length ? [back as number | boolean] : []).map((v, i) => ({ name: "", unit: fn.returns[i]!.unit, value: missing(v, fn.returns[i]!.maybe, fn.returns[i]!.num) ? null : v }));
      const written = fn.params.flatMap((p, i) => {
        if (!p.out || p.shape !== "list") return [];
        const v = (args[i] as Numbers)[0]!;
        return [{ name: p.name, unit: p.unit, value: missing(v, p.maybe, p.num) ? null : v }];
      });
      return [...given, ...written];
    }, "wasm");
    return { name: fn.name, params, results };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e), params };
  }
}

if (typeof document === "undefined" && typeof self !== "undefined" && typeof self.postMessage === "function" && "importScripts" in self) {
  self.onmessage = (e: MessageEvent<Ask>) => self.postMessage(answer(e.data));
  self.postMessage({ ready: true });
}
