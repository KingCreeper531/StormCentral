"use client";

import { useAppStore } from "@/store/app-store";

/** Changes with the 12 or 24-hour clock and the time zone choice (lib/clock): for what remembers the words of a time, so that they're said anew at once. */
export const useTimePrefs = () => useAppStore((s) => `${s.clock} ${s.timeZoneMode}`);
