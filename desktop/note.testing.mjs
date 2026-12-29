// @ts-check
/** What a page leaves for the watcher (src/lib/native/watch-note.ts), for tests with a site that doesn't yet. `sure`: with a custom alert that is always met. */
export function note({ sure = false } = {}) {
  const place = { id: "home", name: "Tulsa, OK", lat: 36.154, lon: -95.9928, country: "US", source: "search" };
  return {
    v: 1, appTells: true, follows: false, lang: "en", canadaLang: "en", gauges: { radiusKm: 50, picks: [] },
    watch: {
      settings: { enabled: true, level: "warnings", watchCurrent: false }, places: [place], units: { temp: "F", wind: "mph", distance: "mi", precip: "in" }, drone: { altitudeM: 100, profileId: "x" }, community: null, server: "https://app.stormcentralwx.com", lang: "en",
      rules: sure ? [{ id: "sure", placeId: "home", metric: "temp", op: "above", value: -100, hours: 24, enabled: true }] : [],
    },
    tray: { place, example: false, unit: "F", h24: false, source: "auto", googleKey: "" },
  };
}
