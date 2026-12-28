import type { Vars } from "../core";

/**
 * Fills `{name}` placeholders, and what only Spanish asks of the text around a value: "la 1 p. m." where others are "las
 * 3 p. m." (and "la medianoche" brings its own), "en 1 min" where more are "en unos 5 min", and "1.75 pulgadas" for "1.75 in", as the weather service writes hail. In Android: Lang.fill.
 */
export function fillEs(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/(\blas |\bunos )?\{(\w+)\}/g, (m, before: string | undefined, k: string) => {
    if (!(k in vars)) return m;
    const v = String(vars[k]);
    const inches = v.replace(/^([\d.,]+)(\s)in$/, (_, n: string, space: string) => `${n}${space}${n === "1" ? "pulgada" : "pulgadas"}`);
    if (before === "las ") return /^las? /.test(v) ? v : (/^0?1[:\s]/.test(v) ? "la " : before) + v;
    return (v === "1" ? "" : (before ?? "")) + inches;
  });
}
