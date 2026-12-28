import type { Vars } from "../core";

/**
 * Fills `{name}` placeholders, and what only Spanish asks of the text around a value: "la 1 p. m." where others are "las
 * 3 p. m.", and "1.75 pulgadas" for "1.75 in", as the weather service writes hail. In Android: Lang.fill.
 */
export function fillEs(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/(\blas )?\{(\w+)\}/g, (m, las: string | undefined, k: string) => {
    if (!(k in vars)) return m;
    const v = String(vars[k]);
    const inches = v.replace(/^([\d.,]+)(\s)in$/, (_, n: string, space: string) => `${n}${space}${n === "1" ? "pulgada" : "pulgadas"}`);
    return (las && /^0?1[:\s]/.test(v) ? "la " : (las ?? "")) + inches;
  });
}
