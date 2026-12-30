/*
 * Sizes for the words in the menu and the bars, whose boxes don't grow. Normally each has the size it's given. When a
 * browser enlarges only the text, it grows as far as its box is wide: units of the box (`cqi`) aren't enlarged with it.
 * The nearest `@container` is the box.
 */

/** A label on one line. `letter` is how wide a letter is on average, as a part of its size: more where a theme sets labels in mono (`--letter`, globals.css). */
export const fitLabel = (text: string, size: string, letter = "var(--letter, 0.5)") => `min(${size}, calc((100cqi) / (${text.length} * ${letter} + 0.4)))`;

/**
 * How the name goes on one line where the browser's larger letters (`scale`: 1.5 for half as large again) leave no room for
 * two in the row: as large as the town's name fits. What comes after it, the state or country, falls away first. Null where
 * two lines have room, `row` px.
 */
export function oneLine(name: string, scale: number, row: number): { town: string; after: string; fontSize: string } | null {
  if (!row || 2 * 1.2 * NAME_PX * scale <= row + 4) return null;
  const end = name.indexOf(",") < 0 ? name.length : name.indexOf(",");
  return { town: name.slice(0, end), after: name.slice(end), fontSize: `min(${NAME_PX}px, max(calc((100cqi - 100px) / ${(end * 0.56 * scale).toFixed(2)}), ${(NAME_PX / scale).toFixed(2)}px))` };
}
/** The name's size in a <PlaceHeader>. */
export const NAME_PX = 21;

/** The place's name: on one line if it can be, else on two of the size `two`. `beside` is what else needs room in the box. */
export const fitName = (name: string, size: string, two: string, beside = "0px") => `min(${size}, max(calc((100cqi - ${beside}) / ${(name.length * 0.56).toFixed(2)}), ${two}))`;
