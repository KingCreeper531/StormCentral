/**
 * Mistakes in a layer's code, in the page's language. The compiler speaks
 * English; the Spanish is a list of its lines (i18n/es/layer-mistakes.ts),
 * loaded the first time somebody needs it.
 */
import type { Lang } from "../../i18n/lang";

export type MistakeWords = (text: string) => string;
const same: MistakeWords = (text) => text;

/** A line with `{0}`, `{1}` … for what changes, as something to compare with. */
interface Line {
  test: RegExp;
  to: string;
}

const HOLE = /\{(\d)\}/g;

export function mistakeWords(list: Readonly<Record<string, string>>): MistakeWords {
  const lines: Line[] = Object.keys(list)
    .filter((k) => k.search(HOLE) >= 0)
    // The line with the most words of its own says the most: that one first.
    .sort((a, b) => b.replace(HOLE, "").length - a.replace(HOLE, "").length)
    .map((k) => ({ test: new RegExp(`^${k.split(HOLE).map((x, i) => (i % 2 ? "(.*?)" : x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("")}$`, "s"), to: list[k]! }));
  const say = (text: string, deep: number): string => {
    if (Object.hasOwn(list, text)) return list[text]!;
    if (deep > 3 || !text) return text;
    for (const { test, to } of lines) {
      const m = test.exec(text);
      // What's in it can be a line of the list too: "This needs a color, but the line ends."
      if (m) return to.replace(HOLE, (_, n: string) => say(m[Number(n) + 1]!, deep + 1));
    }
    return text;
  };
  return (text) => say(text, 0);
}

const LISTS: Partial<Record<Lang, () => Promise<Readonly<Record<string, string>>>>> = {
  es: async () => (await import("../../i18n/es/layer-mistakes")).LAYER_MISTAKES,
};

const ready = new Map<Lang, Promise<MistakeWords>>();

/** What turns a mistake's `text` and `hint` into the page's language. Without the list (offline, say) they stay English. */
export function loadMistakeWords(lang: Lang): Promise<MistakeWords> {
  const list = LISTS[lang];
  if (!list) return Promise.resolve(same);
  let found = ready.get(lang);
  if (!found) {
    found = list().then(mistakeWords, () => {
      ready.delete(lang);
      return same;
    });
    ready.set(lang, found);
  }
  return found;
}
