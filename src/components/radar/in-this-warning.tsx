"use client";

import type { WeatherAlert } from "@/lib/api/types";

export function InThisWarning({ alert }: { alert: WeatherAlert }) {
  void alert;
  return null;
}
