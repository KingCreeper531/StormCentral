/**
 * What the next three hours of 15-minute precipitation say: dry, rain on the
 * way (when, how hard, for how long), or raining now (until when). Shared by
 * the Daily page's nowcast card, the rain-soon notification and, in Java,
 * the Android check (AlertsWorker.rainOutlook); keep them in step (but for
 * `current`, `heavierInMin` and `easesInMin`, which only the card uses).
 *
 * Open-Meteo's 15-minute precipitation is the total for the 15 minutes
 * BEFORE each timestamp, so slot i covers [t[i] - 15 min, t[i]).
 */

export const SLOT_MS = 15 * 60_000;
/** Below this many mm in 15 minutes it's dry (a trace the forecast can't place). */
export const WET_MM = 0.1;

const FORCE = ["light", "moderate", "heavy"] as const;
export type RainIntensity = (typeof FORCE)[number];

export interface RainOutlook {
  state: "dry" | "starting" | "wet";
  /** Minutes until it starts (0 when it's about to); null unless `starting`. */
  startsInMin: number | null;
  /** Minutes until it stops; null when it goes past the end of the forecast. */
  endsInMin: number | null;
  /** Heaviest 15 minutes of this spell, mm. */
  peakMm: number;
  intensity: RainIntensity;
  /** How hard it's coming down in the 15 minutes we're in; null unless `wet`. */
  current: RainIntensity | null;
  /** `wet`: minutes until it's heavier than now, if it gets heavier. */
  heavierInMin: number | null;
  /** `wet`, and it only gets lighter: minutes until it does, before it stops. */
  easesInMin: number | null;
  /** Minutes ahead of now the figures go without a gap: from the start of the rain, when it isn't dry. */
  horizonMin: number;
}

/** Per 15 minutes: under 0.6 mm (≈2.5 mm/h) light, under 2 mm (≈8 mm/h) moderate, more is heavy. */
export function intensityOf(mmPer15: number): RainIntensity {
  return mmPer15 < 0.6 ? "light" : mmPer15 < 2 ? "moderate" : "heavy";
}

/**
 * @param times epoch seconds (end of each 15-minute slot)
 * @param precip mm in each slot
 */
export function rainOutlook(times: readonly number[], precip: readonly (number | null)[], now: number): RainOutlook | null {
  // The slot we're in: the first that ends after now.
  const first = times.findIndex((t) => t * 1000 > now);
  if (first < 0) return null;
  const end = Math.min(times.length, precip.length);
  const wet = (i: number) => (precip[i] ?? 0) >= WET_MM;
  const minsTo = (ms: number) => Math.max(0, Math.round((ms - now) / 60_000));
  const known = (i: number) => i < end && precip[i] != null && Number.isFinite(precip[i]);
  /** Minutes from now up to the first unknown 15 minutes from this one on. */
  const knownFrom = (i: number) => {
    while (known(i)) i++;
    return minsTo(times[i - 1]! * 1000);
  };

  let start = first;
  while (start < end && !wet(start)) start++;
  // Dry only as far as the figures go; without one for now there's nothing to say.
  if (start >= end && !known(first)) return null;
  if (start >= end) return { state: "dry", startsInMin: null, endsInMin: null, peakMm: 0, intensity: "light", current: null, heavierInMin: null, easesInMin: null, horizonMin: knownFrom(first) };

  let stop = start;
  let peak = 0;
  while (stop < end && wet(stop)) peak = Math.max(peak, precip[stop++] ?? 0);
  const endsInMin = known(stop) ? minsTo(times[stop - 1]! * 1000) : null;
  const raining = start === first;
  const force = (i: number) => FORCE.indexOf(intensityOf(precip[i] ?? 0));
  const changes = (is: (i: number) => boolean) => {
    for (let i = start + 1; raining && i < stop; i++) if (is(i)) return minsTo(times[i]! * 1000 - SLOT_MS);
    return null;
  };
  const heavierInMin = changes((i) => force(i) > force(start));
  return {
    state: raining ? "wet" : "starting",
    startsInMin: raining ? null : minsTo(times[start]! * 1000 - SLOT_MS),
    endsInMin,
    peakMm: peak,
    intensity: intensityOf(peak),
    current: raining ? intensityOf(precip[start] ?? 0) : null,
    heavierInMin,
    easesInMin: heavierInMin == null ? changes((i) => force(i) < force(start)) : null,
    horizonMin: knownFrom(start),
  };
}

/** "About 25 min" style rounding: exact under 10, then to 5 minutes. */
export const roundMinutes = (m: number) => (m < 10 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5);

export type PrecipKind = "rain" | "snow" | "mix";

/** From the air temperature (°C), when known: snow at or below 0, either up to 2. */
export function precipKind(tempC: number | null | undefined): PrecipKind {
  if (tempC == null || !Number.isFinite(tempC)) return "rain";
  return tempC <= 0 ? "snow" : tempC <= 2 ? "mix" : "rain";
}

/**
 * Whether what an airport reports can be taken for the place's own where that has 0 to 2 °C, where both fall. Snow up to
 * 1 °C and rain above it was the place's too 86 times in 100, the others 72 (2,446 places; a report's age made no difference).
 */
export const fitsMix = (kind: "snow" | "rain", tempC: number): boolean => (kind === "snow") === tempC <= 1;
