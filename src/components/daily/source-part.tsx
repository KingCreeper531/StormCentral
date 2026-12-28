"use client";

import { meanwhile, useKeptPart } from "@/hooks/use-kept-part";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import type { ForecastSource as Whole } from "./forecast-source";

const loadSource = () => import("./below").then((m) => m.ForecastSource);

/**
 * <ForecastSource>, a line under the figures whose menu few people open: its code comes with the lower part of the page,
 * into a line kept for it. That somebody else's forecast stands in is said without it.
 */
export function ForecastSource(props: React.ComponentProps<typeof Whole>) {
  const t = useT();
  const { Part, ...state } = useKeptPart(loadSource, true);
  if (Part) return <Part {...props} />;
  return (
    <div role="status" className={cn("min-h-[1.875rem] pointer-coarse:min-h-11 note", props.className)}>
      {props.f.notice && <p className="text-ink">{props.f.notice}</p>}
      {meanwhile(t, state)}
    </div>
  );
}
