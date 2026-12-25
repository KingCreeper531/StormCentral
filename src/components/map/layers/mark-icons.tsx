import type { SVGProps } from "react";
import { GLYPHS, type GlyphId } from "@/lib/map-glyphs";
import type { StormMarkKind } from "@/lib/map-marks";
import { triangle, TVS_PINK, TVS_SHAPE, type TvsKind } from "@/lib/tvs-shape";

/**
 * The map's marks for lists and keys, so a row shows the same sign as its mark. They're drawn in the text colour
 * (`currentColor`) with the surface's colour inside, so they fit any theme and any surface that sets
 * --color-surface-1, the dark frame included. Decoration: the row says it in words.
 */
export type MarkProps = Omit<SVGProps<SVGSVGElement>, "name" | "children"> & { /** In px at the normal text size; it grows with the text beside it. */ size?: number };
export const rem = (px: number) => `${px / 16}rem`;

export const Strokes = ({ id, scale, color = "currentColor", width = 2.2 }: { id: GlyphId; scale: number; color?: string; width?: number }) => (
  <g transform={`scale(${scale}) translate(-12 -12)`} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
    {GLYPHS[id].map((d) => (
      <path key={d} d={d} />
    ))}
  </g>
);

/** One sign on its own, as on the time bar. */
export function MarkGlyph({ id, size = 18, ...rest }: MarkProps & { id: GlyphId }) {
  return (
    <svg width={rem(size)} height={rem(size)} viewBox="-12 -12 24 24" aria-hidden {...rest}>
      <Strokes id={id} scale={1} />
    </svg>
  );
}

/** A storm's round sign: ring and sign in the text colour. */
export function StormMarkIcon({ kind, size = 26, ...rest }: MarkProps & { kind: StormMarkKind }) {
  return (
    <svg width={rem(size)} height={rem(size)} viewBox="-13 -13 26 26" aria-hidden {...rest}>
      <circle r={12.1} fill="none" stroke="currentColor" strokeWidth={1.7} />
      <Strokes id={kind} scale={16 / 24} />
    </svg>
  );
}

const corners = (w: number, h: number) =>
  triangle(w, h)
    .map((p) => `${p.x},${p.y}`)
    .join(" ");

/** The triangle where a radar detected rotation: filled for a TVS, white inside for an ETVS, as on the map in every theme. */
export function TvsIcon({ kind, size = 22, ...rest }: MarkProps & { kind: TvsKind }) {
  const { w, h, dark } = TVS_SHAPE;
  return (
    <svg width={rem(size)} height={rem(size)} viewBox="-13 -10.5 26 26" strokeLinejoin="round" aria-hidden {...rest}>
      <polygon points={corners(w, h)} fill={kind === "TVS" ? TVS_PINK : "none"} stroke="currentColor" strokeWidth={dark * 2} paintOrder="stroke" />
      {kind === "ETVS" && <polygon points={corners(w, h)} fill="#ffffff" stroke={TVS_PINK} strokeWidth={2.6} />}
    </svg>
  );
}

/** The dashed arrow, for the line that explains it: "Dashed on the map. Follow official warnings." */
export function EstimateArrowIcon({ size = 34, ...rest }: MarkProps) {
  return (
    <svg width={rem(size)} height={rem((size * 14) / 34)} viewBox="0 0 34 14" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...rest}>
      <path d="M2 7h5M13 7h5M24 7h6" />
      <path d="M26 2.5 31.5 7 26 11.5" />
    </svg>
  );
}
