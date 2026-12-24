/** Written by scripts/build-places.py: don't change it by hand. */
import type { PlaceKind } from "./places";

/** The first and the last year of what is on each list. */
export const LIST_YEARS: Record<PlaceKind, string> = {
  school: "2015–2025",
  care: "2020–2026",
  mobileHomes: "2013–2024",
  airport: "2026",
  hospital: "2026",
  emergencyHospital: "2026",
};
