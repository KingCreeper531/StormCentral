import type { DailyPanelId } from "./daily-layout";

/** What Daily's panels are called, and when one shows that isn't always there. */
export const PANEL_NAMES: Record<DailyPanelId, { label: string; hint?: string }> = {
  storms: { label: "Storms heading your way", hint: "Shows when radar sees a strong storm coming" },
  hero: { label: "Current conditions" },
  nowcast: { label: "Next 3 hours" },
  hourly: { label: "Hourly forecast" },
  radar: { label: "Radar" },
  severe: { label: "Severe weather outlook", hint: "Shows when you're in an SPC risk area" },
  conditions: { label: "Conditions" },
  outlook: { label: "10-day forecast" },
  sunmoon: { label: "Sun and moon" },
  notes: { label: "Forecaster notes", hint: "US only" },
  climate: { label: "Compared with normal", hint: "US only" },
  rainfall: { label: "Rainfall and flooding" },
  fire: { label: "Fire and smoke" },
  reports: { label: "Reports near you" },
};
