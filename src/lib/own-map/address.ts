/** Where scripts/own-map writes our own background map, seen from outside. next.config.ts lets the page ask there. */
export const OWN_MAP_URL = (process.env.NEXT_PUBLIC_OWN_MAP_URL || "https://map.stormcentralwx.com/map").replace(/\/+$/, "");
