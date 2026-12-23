/**
 * For tests: compiles a program on the spot and runs it both ways. The app
 * never loads this (it brings the whole compiler).
 */
import { compile, type CompileOptions } from "./compiler/compile";
import { shapesOf } from "./compiler/wrap";
import { program, type Helpers, type Job, type Program } from "./runtime";

type Anything = { $reset: () => void } & Record<string, (...args: never[]) => unknown>;
export type Loose = { [name: string]: (...args: unknown[]) => unknown };

export function make<F = Loose>(source: string, options?: CompileOptions): Program<F> {
  const c = compile(source, options);
  let text = "";
  for (const b of c.wasm) text += String.fromCharCode(b);
  return program<F>({ name: "test", wasm: btoa(text), js: new Function("$", c.js) as ($: Helpers) => Anything, shapes: shapesOf(c), messages: c.messages });
}

/** The job's answer, after making sure that WebAssembly, plain JavaScript and the version with every check in place all give it. */
export function agree<T, F = Loose>(source: string, job: (program: Job<F>) => T): T {
  const fast = make<F>(source);
  const careful = make<F>(source, { checked: true });
  const answers = [() => fast.run(job, "wasm"), () => fast.run(job, "js"), () => careful.run(job, "wasm"), () => careful.run(job, "js")].map((f) => {
    try {
      return { got: f() };
    } catch (e) {
      return { error: String(e) };
    }
  });
  const [first, ...rest] = answers.map(say);
  const names = ["plain JavaScript", "WebAssembly with every check", "plain JavaScript with every check"];
  rest.forEach((r, i) => {
    if (r !== first) throw new Error(`${names[i]} says\n${r}\nbut WebAssembly says\n${first}`);
  });
  const a = answers[0]!;
  if ("error" in a) throw new Error(a.error);
  return a.got as T;
}

/** A value as text that keeps -0 and "not a number" apart. */
const say = (x: unknown): string => JSON.stringify(x, (_, v: unknown) => (typeof v === "number" ? (Object.is(v, -0) ? "-0" : String(v)) : ArrayBuffer.isView(v) ? Array.from(v as unknown as ArrayLike<number>) : v));
