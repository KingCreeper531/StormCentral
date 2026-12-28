/**
 * Translation core, free of React and the DOM (notification text uses it in
 * the alert engine too).
 *
 * English is the source language and the lookup key: code says
 * `t("Rain starting in about {n} min", { n })`, and each language maps the
 * English text to its own. Anything missing falls back to English, so a new
 * string never shows blank. The other languages' words come from outside
 * (`addWords`): a page only loads the ones it shows (./words), and what isn't
 * a page has them all (./all).
 */
import { localeFor, type Lang } from "./lang";

export { isLangPref, LANGS, localeFor, resolveLang, type Lang, type LangPref } from "./lang";
export type Vars = Record<string, string | number>;

const DICTS: Partial<Record<Lang, Readonly<Record<string, string>>>> = {};

const FILLS: Partial<Record<Lang, typeof fill>> = {};

/** `how`: that language's own way to put a value into its text (es/fill.ts). */
export function addWords(lang: Lang, words: Readonly<Record<string, string>>, how?: typeof fill) {
  DICTS[lang] = words;
  FILLS[lang] = how;
}

/** Whether `lang` can be shown: until its words are here, everything would be in English. */
export const hasWords = (lang: Lang) => lang === "en" || lang in DICTS;

/** Fills `{name}` placeholders. Unknown placeholders are left as they are. */
export function fill(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** The text in `lang`, with placeholders filled. */
export function translate(lang: Lang, en: string, vars?: Vars): string {
  return (FILLS[lang] ?? fill)(DICTS[lang]?.[en] ?? en, vars);
}

/** Singular or plural English form by `n` (`{n}` is filled), then translated. */
export function translatePlural(lang: Lang, n: number, one: string, other: string, vars?: Vars): string {
  return translate(lang, n === 1 ? one : other, { n, ...vars });
}

export interface Translator {
  (en: string, vars?: Vars): string;
  /** `t.plural(3, "{n} report", "{n} reports")` */
  plural(n: number, one: string, other: string, vars?: Vars): string;
  readonly lang: Lang;
  /** For Intl: "en-US" or "es-US". */
  readonly locale: string;
}

const cache = new Map<Lang, Translator>();

/** A translator bound to one language (stable per language, safe in deps arrays). */
export function translator(lang: Lang): Translator {
  const hit = cache.get(lang);
  if (hit) return hit;
  const t = ((en: string, vars?: Vars) => translate(lang, en, vars)) as Translator;
  Object.assign(t, {
    plural: (n: number, one: string, other: string, vars?: Vars) => translatePlural(lang, n, one, other, vars),
    lang,
    locale: localeFor(lang),
  });
  cache.set(lang, t);
  return t;
}
