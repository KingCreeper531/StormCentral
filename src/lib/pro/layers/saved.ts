/**
 * The layers someone keeps: a list of codes. The code is all there is to a
 * layer; its name is in it. Whatever is read back (an older save, a damaged
 * one, one from the account) goes through `cleanLayers`.
 */
import { LIMITS } from "./model";
import { nameIn, textProblem, tidyCode } from "./text";

export interface SavedLayer {
  id: string;
  /** For lists. The one in the code, or the last one there was while that can't be read. */
  name: string;
  code: string;
}

/** Why a layer can't be kept: there are too many, it's too long, all together are, or the device's storage is full or off. */
export type SaveProblem = "many" | "long" | "all" | "storage";

const ID = /^rl-[a-z0-9]{4,16}$/;
export const newLayerId = () => `rl-${Math.random().toString(36).slice(2, 10).padEnd(8, "0")}`;

/** A ready-made layer's name where a saved one has its id. */
export const readyId = (id: string) => `ready-${id}`;
/** What a panel can hold: a saved layer's id, or a ready-made one's. Whether it's still there is another question. */
export const isLayerId = (v: unknown): v is string => typeof v === "string" && (ID.test(v) || /^ready-[a-z]{3,12}$/.test(v));

const nameOf = (code: string, before: unknown) => nameIn(code) || (typeof before === "string" && !textProblem(before) ? before : "");

export const sizeOfAll = (layers: readonly SavedLayer[]) => layers.reduce((n, l) => n + l.code.length + l.name.length, 0);

/** Whether a list can be kept as it is. */
export function saveProblem(layers: readonly SavedLayer[]): SaveProblem | null {
  if (layers.length > LIMITS.layers) return "many";
  if (layers.some((l) => l.code.length > LIMITS.code)) return "long";
  return sizeOfAll(layers) > LIMITS.all ? "all" : null;
}

/** A layer as it's kept. */
export const layerOf = (code: string, id = newLayerId(), before: unknown = ""): SavedLayer => {
  const tidy = tidyCode(code);
  return { id, name: nameOf(tidy, before), code: tidy };
};

/**
 * What was saved, checked: things that aren't layers are left out, and so is
 * what's past the limits. A layer whose code has a mistake stays: it's
 * somebody's work, and the editor shows what's wrong in it.
 */
export function cleanLayers(raw: unknown): SavedLayer[] {
  const out: SavedLayer[] = [];
  const ids = new Set<string>();
  for (const x of Array.isArray(raw) ? (raw as unknown[]) : []) {
    const { id, name, code } = (x && typeof x === "object" ? x : {}) as Partial<Record<string, unknown>>;
    if (typeof code !== "string" || !code.trim() || code.length > LIMITS.code) continue;
    const l = layerOf(code, typeof id === "string" && ID.test(id) && !ids.has(id) ? id : newLayerId(), name);
    if (saveProblem([...out, l])) break;
    ids.add(l.id);
    out.push(l);
  }
  return out;
}

/** The same layer under another name, or as it is when it has none to change. */
export function renamed(code: string, name: string): string {
  const old = nameIn(code);
  if (!old) return code;
  const at = code.indexOf('"', code.search(/^[ \t]*layer\b/m));
  const end = code.indexOf('"', at + 1);
  return `${code.slice(0, at + 1)}${name.replace(/["\s]+/g, " ").trim().slice(0, LIMITS.name)}${code.slice(end)}`;
}

/** "Hail" → "Hail 2", or the next number that's free. */
export function nextName(name: string, taken: readonly string[]): string {
  const base = name.replace(/ \d{1,3}$/, "");
  for (let n = 2; ; n++) {
    const next = `${base.slice(0, LIMITS.name - 4)} ${n}`;
    if (!taken.includes(next)) return next;
  }
}
