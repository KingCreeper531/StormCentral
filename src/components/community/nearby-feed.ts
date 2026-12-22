/** The posts near a place, as asked for by everything on Daily that shows them, so they are fetched once. */
export const nearbyFeed = (loc: { lat: number; lon: number }, radiusKm: number) => ({ sort: "nearby", lat: loc.lat.toFixed(2), lon: loc.lon.toFixed(2), radiusKm: String(Math.round(radiusKm)) });
