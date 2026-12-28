/** How colors look, and how different two of them, for usual eyes and for red- and green-blind ones. For tests. */
export type Rgb = readonly number[];
export const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** `over` on `under`, that opaque. */
export const blend = (under: Rgb, over: Rgb, opacity: number): Rgb => under.map((v, i) => v + (over[i]! - v) * opacity);
const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);

/** What someone without red (protan) or green (deutan) cones sees, in linear light: Machado, Oliveira and Fernandes 2009, severity 1. */
export const EYES: Record<"usual" | "protan" | "deutan", number[][]> = {
  usual: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
};
export type Eyes = keyof typeof EYES;

export function lab(color: Rgb, eyes: Eyes): [number, number, number] {
  const c = color.map(linear);
  const [r, g, b] = EYES[eyes].map((row) => Math.min(1, Math.max(0, row.reduce((sum, m, i) => sum + m * c[i]!, 0)))) as [number, number, number];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = [f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), f(0.2126 * r + 0.7152 * g + 0.0722 * b), f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** How different two colors look (CIE76). */
export const apart = (a: Rgb, b: Rgb, eyes: Eyes) => Math.hypot(...lab(a, eyes).map((v, i) => v - lab(b, eyes)[i]!));
