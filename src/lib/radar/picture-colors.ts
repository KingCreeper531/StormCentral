/** Which colours a reflectivity picture comes in, and NOAA's own: the maps, their legend, the key on air and the cursor all go by this one place. */

export type PictureScale = "noaa" | "classic" | "canada";

/** NOAA's scale, which IEM's super-res pictures (N0Q, N0B) and the HRRR share, the bright old one of N0R (the archive before about 2010), or the rain rates of Canada's composite. */
export const scaleOf = (url: string): PictureScale => (url.includes("RADAR_1KM_RRAI") ? "canada" : /ridge::[A-Z0-9]+-[A-Z0-9]{2}R-/.test(url) ? "classic" : "noaa");

/** NOAA's reflectivity colours every 5 dBZ, from NOAA_FROM to 80 (the last goes on from 76), with straight lines between them. */
export const NOAA_COLORS = "846e90 8d8180 969153 b2b283 d2d4b4 b0b6b4 949bb5 6376a8 435e9f 5eadcf 52d6a2 0ed614 0b880f 095e09 ffe200 ffb100 ff0000 b10000 ffffff ff75ff ac00fc 05ecf0 059ca0".split(" ");
export const NOAA_FROM = -30;
