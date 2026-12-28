/** Sky and haze at the horizon when the map is tilted. A file of its own: a flat map, everybody's first one, has none. */
export function skyFor(dark: boolean): Record<string, unknown> {
  return dark
    ? { "sky-color": "#05070c", "horizon-color": "#141b29", "fog-color": "#0b0f17", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75, "atmosphere-blend": 0 }
    : { "sky-color": "#a9c8ec", "horizon-color": "#e4edf7", "fog-color": "#eef2f7", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75, "atmosphere-blend": 0 };
}
