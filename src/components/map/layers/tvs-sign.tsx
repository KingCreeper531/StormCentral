import { triangle, TVS_PALE, TVS_SHAPE, TVS_SMALL } from "@/lib/tvs-shape";
import { rem, TvsIcon } from "./mark-icons";

const CORNERS = triangle()
  .map((p) => `${p.x},${p.y}`)
  .join(" ");

/** A rotation's triangle as the radar's map has it, the small ones too (lib/tvs-rule). Daily has none of those, and starts without this. */
export function TvsSign({ kind, small, size = 22, ...rest }: React.ComponentProps<typeof TvsIcon> & { small?: boolean }) {
  if (!small) return <TvsIcon kind={kind} size={size} {...rest} />;
  return (
    <svg width={rem(size)} height={rem(size)} viewBox="-13 -10.5 26 26" strokeLinejoin="round" aria-hidden {...rest}>
      <polygon points={CORNERS} fill={TVS_PALE} stroke="currentColor" strokeWidth={TVS_SHAPE.dark * 2} paintOrder="stroke" transform={`scale(${TVS_SMALL})`} />
    </svg>
  );
}
