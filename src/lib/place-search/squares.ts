/** The half-degree squares the names of positions come in (scripts/place-search/build-names.ts, /api/places/names). */
export const SQUARE = 0.5;
/** An outline's points are steps in their square, about 27 m each. */
export const SQUARE_STEPS = 2048;

/**
 * How far an outline goes on past its square: about a kilometre, so that right at a square's edge the town or lake across it
 * is known too. Longer than any distance naming.ts looks for.
 */
export const MARGIN_STEPS = 50;

/** Name, state ("OK") and rings, each [x, y, dx, dy, dx, dy, …] from the square's southwest corner. */
export type Outline = [name: string, state: string, rings: number[][]];
/** A town near the square: name, state or country, latitude, longitude, weight (format.ts), and 1 in the US. */
export type Town = [name: string, of: string, lat: number, lon: number, weight: number, us: 0 | 1];

/** What the browser finds a position's name with. */
export interface NameSquare {
  towns: Outline[];
  counties: Outline[];
  waters: Outline[];
  near: Town[];
}

const COLUMNS = 360 / SQUARE;
const ROWS = 180 / SQUARE;
export const SQUARES = COLUMNS * ROWS;
export const squareOf = (lat: number, lon: number) =>
  Math.min(ROWS - 1, Math.max(0, Math.floor((lat + 90) / SQUARE))) * COLUMNS + (((Math.floor((lon + 180) / SQUARE) % COLUMNS) + COLUMNS) % COLUMNS);
/** Its southwest corner. */
export const cornerOf = (square: number) => ({ lat: Math.floor(square / COLUMNS) * SQUARE - 90, lon: (square % COLUMNS) * SQUARE - 180 });
