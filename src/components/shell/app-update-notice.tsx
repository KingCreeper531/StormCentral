"use client";

import { usePartOnlyIn } from "@/hooks/use-persistent-part";
import { isNativeApp } from "@/lib/platform";

const loadUpdate = () => import("./app-update").then((m) => m.AppUpdate);

/** The Android app's "a new version is out" (./app-update). */
export function AppUpdateNotice() {
  const { Part: Update } = usePartOnlyIn(isNativeApp, loadUpdate);
  return Update ? <Update /> : null;
}
