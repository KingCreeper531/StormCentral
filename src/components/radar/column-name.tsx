import { useHeight } from "@/hooks/use-height";
import { fitName } from "../shell/fit";
import { useTopPlace } from "../shell/place-header";

/** The name's size, px. */
const SIZE = 21;

/**
 * How a place's name goes on one line where the browser's larger letters (`scale`: 1.5 for half as large again) leave no room
 * for two in the row: as large as the town fits. What comes after it, the state or country, falls away first. Null where two
 * lines have room, `row` px.
 */
export function oneLine(name: string, scale: number, row: number): { town: string; after: string; fontSize: string } | null {
  if (!row || 2 * 1.2 * SIZE * scale <= row + 4) return null;
  const end = name.indexOf(",") < 0 ? name.length : name.indexOf(",");
  return { town: name.slice(0, end), after: name.slice(end), fontSize: `min(${SIZE}px, max(calc((100cqi - 100px) / ${(end * 0.56 * scale).toFixed(2)}), ${(SIZE / scale).toFixed(2)}px))` };
}

/** The place's name at the top of Radar's column and its small card (shell/place-header), whose row doesn't grow: on two lines its head was cut off there. */
export function ColumnName() {
  const { name } = useTopPlace();
  const [rowRef, row] = useHeight<HTMLSpanElement>();
  // 100 px as they're drawn: how much larger the browser makes the letters.
  const [probe, drawn] = useHeight<HTMLSpanElement>();
  const one = oneLine(name, drawn / 100, row);
  return (
    <span aria-hidden data-place-name="header" className="pointer-events-none relative min-w-0 grow leading-[1.2] font-[650] tracking-[-0.02em]">
      <span className={one ? "line-clamp-1" : "line-clamp-2"} style={{ overflowWrap: one ? "anywhere" : undefined, fontSize: one?.fontSize ?? fitName(name, `${SIZE}px`, "6.4cqi", "80px") }}>
        {one ? (
          <>
            {/* Cut at a letter, not at the space: "Colorado Spri…". */}
            {one.town.replaceAll(" ", "\u00a0")}
            <span className="inline-block whitespace-nowrap">{one.after}</span>
          </>
        ) : (
          name
        )}
      </span>
      <span ref={rowRef} className="invisible absolute top-0 left-0 w-px" style={{ height: "var(--place-h)" }} />
      <span ref={probe} className="invisible absolute top-0 left-0 w-px overflow-hidden leading-none" style={{ fontSize: 100 }}>
        &nbsp;
      </span>
    </span>
  );
}
