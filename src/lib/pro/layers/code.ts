/**
 * A layer's code from what the sliders and pickers hold (tree.ts goes the
 * other way, with the compiler's help). Reading the code back gives the same
 * rules (code.test.ts), so switching between the two never changes a layer.
 */
import { LIMITS, readOf, type Condition, type LayerRules } from "./model";

/** A number as it's written: no exponent, and without what adding up in halves leaves behind (0.30000000000000004). */
export function digits(v: number): string {
  if (!Number.isFinite(v)) return "0";
  const s = String(Number(v.toPrecision(12)) + 0);
  return s.includes("e") ? v.toFixed(10).replace(/\.?0+$/, "").replace(/^-0$/, "0") : s;
}

function conditionCode({ read, how, op, value, unit }: Condition): string {
  const own = readOf(read).unit;
  const x = how === "size" ? `abs(${read})` : how === "before" ? `${read}_before` : how === "change" ? `${read} - ${read}_before` : read;
  const to = unit === own ? x : `${how === "change" ? `(${x})` : x} to ${unit}`;
  return `${to} ${op} ${digits(value)}${unit === "number" ? "" : ` ${unit}`}`;
}

/** Text as it can be in quotes. */
const plain = (text: string, most: number) => text.replace(/["\s]+/g, " ").trim().slice(0, most).trim();
const comment = (text: string, indent: string) =>
  text
    .split("\n")
    .map((l) => `${indent}#${l.trim() ? ` ${l.trimEnd()}` : ""}\n`)
    .join("");

/**
 * The Stormy code of a layer:
 *
 *     layer "Danger spots"
 *       color pink "Rotation inside the storm"
 *         where rotation > 0.4 and rain > 30 dBZ
 *       color gray where rain > 15 dBZ
 */
export function codeOf({ name, note, rules }: LayerRules): string {
  let out = `${note ? comment(note, "") : ""}layer "${plain(name, LIMITS.name)}"\n`;
  for (const r of rules) {
    const where = `where ${r.all.length ? r.all.map(conditionCode).join(" and ") : "true"}`;
    // Hidden places have nothing in the legend.
    const label = r.color === "none" ? "" : plain(r.label, LIMITS.label);
    if (r.note) out += comment(r.note, "  ");
    out += label ? `  color ${r.color} "${label}"\n    ${where}\n` : `  color ${r.color} ${where}\n`;
  }
  return out;
}
