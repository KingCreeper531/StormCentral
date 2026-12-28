/**
 * Where the radars in Europe's shared picture see, for what has to be known before there's a picture: whether a map or a
 * place has this radar at all. Greece, most of Turkey, Ukraine and southern Italy have none in it. The pictures themselves
 * say it to the kilometer, and of their own moment.
 *
 * Counted on OPERA's ten sample files of November 4, 2026 (europe.ts): a row for every degree of latitude from 73° north to 34°,
 * a bit for every degree of longitude from 28° west to 36° east, set where a third of it was seen: where it's half and half
 * there is a picture, and that has the stripes.
 */
// prettier-ignore
const ROWS = "3fff8 3ffffe 1ffffff 7fffffe 1ffffffc 1fff00003ffffff8 3fffe0001ffffff8 7fffe0001ffffff8 ffffe0007ffffffe ffff80007ffffffe 3f8000003ffffffe 3fffffffe e07fffffffc 3fffffffffe0 7fffffffffc0 3ffdffffffc0 1ffc7fffff00 3ffcffffff80 3fffffffff80 3fffffffff80 3ffffffffe00 1ffffffff800 7fffffffc00 ffffffffc00 fffffffffc0 fffffffffe0 3ffffffffe0 3fffffffffe0 7fffffffffe0 ffffffffffe0 ffffffffbfc0 7fffff9f0000 7fffff040000 7fffc0000000 7fffc0000000 7fff80700000 7ff800f80000 3fc000f80000 38000700000".split(" ");

const [WEST, NORTH, COLS] = [-28, 73, 64];

/** The box around it all: [w, s, e, n]. */
export const EUROPE_BOUNDS: [number, number, number, number] = [WEST, NORTH - ROWS.length, WEST + COLS, NORTH];

const seen = (row: string, col: number) => (parseInt(row.at(-1 - (col >> 2)) ?? "0", 16) >> (col & 3)) & 1;

/** Whether Europe's radars see any of this view [w, s, e, n]; of a place, given as a view without a size, whether they see it. */
export const europeSees = ([w, s, e, n]: readonly number[]): boolean =>
  ROWS.some((row, r) => {
    if (s! >= NORTH - r || n! < NORTH - r - 1) return false;
    // Counted from the east, as the bits are.
    for (let c = 0; c < COLS; c++) if (w! < WEST + COLS - c && e! >= WEST + COLS - c - 1 && seen(row, c)) return true;
    return false;
  });
