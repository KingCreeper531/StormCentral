"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { alertsUnknown, inEffect } from "@/lib/alerts";
import { sleptSince } from "@/lib/device-clock";
import type { AlertsResponse } from "@/lib/api/types";
import { useAppStore } from "@/store/app-store";
import { useLasting } from "./use-lasting";

/** Longer than this nobody is left with "Checking warnings". */
const SILENCE_MS = 20_000;

/**
 * Whether it's to be said that the place's warnings aren't known. A question counts as failed only after 12 seconds and
 * more, and then there's another try. So it's said after the second one that failed, or once this much time went by
 * without any answer: the weather service and our server can both take a question and say nothing. The app goes on trying.
 * An answer from before the device slept is none, nor is one that was kept for another spot (`elsewhere`) once its warnings are over.
 * Once said it stays until an answer comes: a new question starts with no failed try, and would take it back for a few seconds.
 */
export function usePlaceUnknown(local: UseQueryResult<AlertsResponse>, answered: boolean, now: number): boolean {
  const place = useAppStore((s) => `${s.location.lat},${s.location.lon}`);
  const silent = useLasting((!answered || sleptSince(local.dataUpdatedAt)) && local.isEnabled, SILENCE_MS, place);
  const failing = alertsUnknown(answered ? local : { ...local, data: undefined }, now);
  const which = `${place} ${local.dataUpdatedAt}`;
  const [said, setSaid] = useState("");
  if (failing && said !== which) setSaid(which);
  if (local.data?.elsewhere && !inEffect(local.data.alerts, now).length) return true;
  return failing || silent || said === which;
}
