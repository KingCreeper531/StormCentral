/**
 * Stormy source in, both outputs out. Runs on a computer when the app is made
 * (`npm run stormy`) and in tests, never in the app itself.
 */
import { check, type Signature } from "./check";
import { checkEach } from "./each";
import { StormyError, StormyErrors } from "./errors";
import { printJs } from "./js";
import type { ModuleIR } from "./ir";
import { inline, optimize } from "./optimize";
import { parse } from "./parser";
import { printWasm } from "./wasm";

export interface Compiled {
  wasm: Uint8Array<ArrayBuffer>;
  /** The body of a function that takes the helpers `$` and gives the exported functions. */
  js: string;
  signatures: Signature[];
  messages: string[];
}

export interface CompileOptions {
  /** For messages. */
  file?: string;
  /** Keeps every check right at its place in the source, for finding out where something goes wrong. */
  checked?: boolean;
}

export const compile = (source: string, options?: CompileOptions): Compiled => compiled(source, options, (program, signatures) => {
  const js = printJs(program);
  return { wasm: printWasm(program), js, signatures, messages: program.messages };
});

/** The program up to where the outputs part, given to `print`. */
export function compiled<T>(source: string, { file = "program.stormy", checked = false }: CompileOptions = {}, print: (program: ModuleIR, signatures: Signature[]) => T): T {
  const errors: StormyError[] = [];
  const stop = () => {
    if (errors.length) throw new StormyErrors(errors, source, file);
  };
  const items = parse(source, errors);
  stop();
  const { program, signatures } = check(items, source, errors);
  stop();
  try {
    inline(program);
    for (const f of program.fns.values()) checkEach(f);
    for (const f of program.fns.values()) optimize(f, checked);
    return print(program, signatures);
  } catch (e) {
    if (!(e instanceof StormyError)) throw e;
    errors.push(e);
    stop();
    throw e;
  }
}
