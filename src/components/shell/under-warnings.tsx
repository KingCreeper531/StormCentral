"use client";

import { useEffect, useState } from "react";
import { useLocalAlerts } from "@/hooks/queries";
import { PageLoading } from "./page-loading";

/** A page doesn't wait longer than this for the warnings that go above it, ms. */
const WAITS_MS = 1_500;

/** Such a page, once it's known whether there's a warning to go above it: that would push it down a moment after it came. */
export function UnderWarnings({ children }: { children: React.ReactNode }) {
  const known = !useLocalAlerts().isPending;
  const [open, setOpen] = useState(known);
  if (known && !open) setOpen(true);
  useEffect(() => {
    if (open) return;
    const timer = setTimeout(() => setOpen(true), WAITS_MS);
    return () => clearTimeout(timer);
  }, [open]);
  return open ? children : <PageLoading />;
}
