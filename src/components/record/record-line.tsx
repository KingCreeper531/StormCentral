"use client";

import { ChevronRight } from "lucide-react";
import Link from "../ui/link";
import { useForecastRecord } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import { useT } from "@/lib/i18n/use-t";
import { recordLine } from "./record-text";

/** "Tomorrow's high was within 3° on 26 of the last 30 days near you", under the forecast's source. It opens the page about it. */
export function RecordLine() {
  const t = useT();
  const { units } = useFormat();
  const r = useForecastRecord().data;
  const text = r && recordLine(r, t, units.temp);
  if (!text) return null;
  return (
    <Link href="/forecast-record" className="-mx-1.5 inline-flex min-h-[1.875rem] max-w-full items-center gap-0.5 rounded-[var(--radius-control)] px-1.5 text-[0.84375rem] leading-[1.125rem] text-ink-2 hover:text-ink hover:underline pointer-coarse:min-h-11">
      <span className="min-w-0">{text}</span>
      <ChevronRight className="size-[0.9375rem] shrink-0" aria-hidden />
    </Link>
  );
}
