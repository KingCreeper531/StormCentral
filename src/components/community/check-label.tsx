"use client";

import { Radar } from "lucide-react";
import { useId, useState } from "react";
import { useFormat } from "@/hooks/use-format";
import { useT } from "@/lib/i18n/use-t";
import type { ReportCheck } from "@/lib/report-check";
import { checkLabel, checkReasons } from "@/lib/report-check-text";
import { cn } from "@/lib/utils";

/**
 * How a report compares with the radar, the warnings and the rest: one quiet label, and what it went by when it is
 * pressed. `render` puts the label where the card wants it (among its chips, in its last line) and the reasons under it.
 */
export function useCheckLabel(check: ReportCheck | undefined, className?: string): { label: React.ReactNode; reasons: React.ReactNode } {
  const t = useT();
  const { units } = useFormat();
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!check) return { label: null, reasons: null };
  return {
    label: (
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={id}
        title={t("What this goes by")}
        // The label is as small as the marks beside it; the finger gets more room around it.
        className={cn("relative cursor-pointer before:absolute before:-inset-x-1 before:-inset-y-3.5 before:content-[''] hover:text-ink aria-expanded:text-ink", check.level === "fits" && "text-ink", className)}
      >
        <Radar className={cn("size-3 shrink-0", check.level === "fits" ? "text-accent" : "text-ink-3")} aria-hidden />
        {t(checkLabel(check))}
      </button>
    ),
    reasons: (
      <ul id={id} hidden={!open} className="note mt-2 space-y-0.5">
        {open && checkReasons(check, t, units).map((line) => <li key={line}>{line}</li>)}
      </ul>
    ),
  };
}
