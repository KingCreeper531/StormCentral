import type { Category } from "@/lib/community";
import type { StormReportKind } from "@/lib/feeds/storm-reports";
import { GLYPHS } from "@/lib/map-glyphs";
import { POST_GLYPH, REPORT_GLYPH } from "@/lib/report-glyphs";
import { rem, Strokes, type MarkProps } from "./mark-icons";

/** A report's tile: an outlined square for an official report, a filled disc for a spotter's post. */
export function ReportMarkIcon({ size = 30, ...props }: MarkProps & ({ report: StormReportKind; post?: undefined } | { post: Category; report?: undefined })) {
  const { report, post, ...rest } = props;
  return (
    <svg width={rem(size)} height={rem(size)} viewBox="-15 -15 30 30" aria-hidden {...rest}>
      {report ? (
        <>
          <rect x={-13.5} y={-13.5} width={27} height={27} rx={6} fill="none" stroke="currentColor" strokeWidth={1.8} />
          <Strokes paths={GLYPHS[REPORT_GLYPH[report]]} scale={18 / 24} />
        </>
      ) : (
        <>
          <circle r={14} fill="currentColor" />
          <Strokes paths={GLYPHS[POST_GLYPH[post!]]} scale={18 / 24} color="var(--color-surface-1)" />
        </>
      )}
    </svg>
  );
}
