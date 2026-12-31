import { useHeight, useSize } from "@/hooks/use-height";
import { fitName } from "../shell/fit";
import { useTopPlace } from "../shell/place-header";

/** The name's size, px, and the smallest it's drawn on its one line before it's cut. */
const SIZE = 21;
const LEAST = 16;
/** The boxes of two lines may be this much higher than the row, px: their letters aren't. */
const OVER = 8;
/** The whole name on one line is worth letters this much smaller. */
const WORTH = 0.86;

/** Letters this large are the browser's larger ones. (Of 100 px.) */
const LARGER = 105;

/** What is measured, px as drawn. `lines`: the height of the name as the other pages have it, on one line or two, and `letters` its size there; `width`: its room; `row`: the row's height; `whole`, `town`, `word`: the name, its first part and its longest word in letters of 100 px. */
interface Measured {
  lines: number;
  letters: number;
  width: number;
  row: number;
  whole: { width: number; height: number };
  town: { width: number };
  word: { width: number };
}

/** How the name goes on one line, where the browser's larger letters make its two lines higher than the row or cut a long word: all of it, or the town alone. Null where it stays as on the other pages. */
export function oneLine({ lines, letters, width, row, whole, town, word }: Measured): { size: number; all: boolean } | null {
  if (!row || !width || whole.height <= LARGER || (lines <= row + OVER && (word.width * letters) / whole.height <= width)) return null;
  // (The browser enlarges what is asked for.)
  const scale = whole.height / 100;
  const fits = (w: number) => Math.floor((width / w) * 990) / 10;
  const usual = letters / scale;
  if (fits(whole.width) >= WORTH * usual) return { size: Math.min(usual, fits(whole.width)), all: true };
  return { size: Math.min(SIZE, Math.max(LEAST / scale, fits(town.width))), all: false };
}

const LETTERS = "font-[650] tracking-[-0.02em]";
/** In letters of 100 px, or in the name's own: only measured. */
const PROBE = `block w-max whitespace-nowrap leading-none ${LETTERS}`;
/** As narrow as its longest word. */
const WORD = `block w-min leading-none ${LETTERS}`;

/**
 * The place's name at the top of Radar's column and its small card (shell/place-header). As on the other pages, only that
 * the row doesn't grow here: with the browser's larger letters the head of the first of two lines was cut off. Then it
 * goes on one: the clock gives way first, then a little of its size, then the state or country.
 *
 * Nothing that is measured may depend on what is decided by it, or the two go back and forth forever. So the name as on the
 * other pages always stands there and takes its room, also unseen; what goes on one line only lies over it.
 */
export function ColumnName() {
  const { name } = useTopPlace();
  const [asEver, { width, height: lines }] = useSize<HTMLSpanElement>();
  const [lettersRef, letters] = useHeight<HTMLSpanElement>();
  const [wholeRef, whole] = useSize<HTMLSpanElement>();
  const [townRef, town] = useSize<HTMLSpanElement>();
  const [wordRef, word] = useSize<HTMLSpanElement>();
  const [rowRef, row] = useHeight<HTMLSpanElement>();
  const one = oneLine({ lines, letters, width, row, whole, town, word });
  const usual = { fontSize: fitName(name, `${SIZE}px`, "6.4cqi", "80px") };
  const end = name.includes(",") ? name.indexOf(",") : name.length;
  return (
    <span aria-hidden data-place-name="header" data-larger={whole.height > LARGER || undefined} className="pointer-events-none relative block min-w-0 grow" style={one ? { maxHeight: "var(--place-h)" } : undefined}>
      <span ref={asEver} className={`line-clamp-2 leading-[1.2] ${LETTERS} ${one ? "invisible" : ""}`} style={usual}>
        {name}
      </span>
      {one && (
        <span data-one-line className={`absolute inset-x-0 top-1/2 line-clamp-1 -translate-y-1/2 leading-[1.2] ${LETTERS}`} style={{ fontSize: one.size, overflowWrap: "anywhere" }}>
          {/* Cut at a letter, not at the space: "Colorado Spri…". */}
          {(one.all ? name : name.slice(0, end)).replaceAll(" ", "\u00a0")}
          {!one.all && <span className="inline-block whitespace-nowrap">{name.slice(end)}</span>}
        </span>
      )}
      <span className="invisible absolute top-0 left-0 block size-0 overflow-hidden">
        <span ref={lettersRef} className={PROBE} style={usual}>
          &nbsp;
        </span>
        <span ref={wholeRef} className={PROBE} style={{ fontSize: 100 }}>
          {name}
        </span>
        <span ref={townRef} className={PROBE} style={{ fontSize: 100 }}>
          {name.slice(0, end)}
          {end < name.length && "…"}
        </span>
        <span ref={wordRef} className={WORD} style={{ fontSize: 100 }}>
          {name}
        </span>
        <span ref={rowRef} className="block" style={{ height: "var(--place-h)" }} />
      </span>
    </span>
  );
}
