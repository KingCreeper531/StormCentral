"use client";

import { usePartOnlyIn } from "@/hooks/use-part-only-in";
import { isNativeApp } from "@/lib/platform";
import { untilThere } from "@/lib/until-there";

const loadUpdate = untilThere(() => import("./app-update").then((m) => m.AppUpdate));

/** The Android app's "a new version is out" (./app-update). */
export function AppUpdateNotice() {
  const { Part: Update } = usePartOnlyIn(isNativeApp, loadUpdate);
  return Update ? <Update /> : null;
}
