/** Ratings EF0 to EF5: one hue, each step told from the next by brightness alone, also by color-blind people. The rating is always written out too. */
export const EF_DARK = ["#75411f", "#9a5421", "#bf6a22", "#e58b36", "#f8b566", "#ffe0b0"] as const;
export const EF_LIGHT = ["#e2964a", "#cf7a30", "#b45c1b", "#924412", "#6c2e0e", "#44190a"] as const;
export const UNRATED = "#7d838c";
/** The winds the scale gives each rating, mph (3-second gusts). */
export const EF_MPH: readonly (readonly [number, number | null])[] = [[65, 85], [86, 110], [111, 135], [136, 165], [166, 200], [201, null]];
