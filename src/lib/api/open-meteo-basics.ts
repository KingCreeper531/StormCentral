/** What every question to Open-Meteo needs. Apart from the forecast's code, or a map layer brought all of that along. */
export const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
export const AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";

export type Series = (number | null)[];

export interface RawBlock {
  time: number[] | number;
  [k: string]: unknown;
}

export function remap<K extends string>(block: RawBlock | undefined, vars: Record<string, K>, length: number) {
  const out = {} as Record<K, Series>;
  for (const [api, key] of Object.entries(vars)) {
    const v = block?.[api];
    out[key] = Array.isArray(v) ? (v as Series) : new Array<null>(length).fill(null);
  }
  return out;
}
