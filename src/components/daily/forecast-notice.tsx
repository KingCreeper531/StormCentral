import type { Forecast } from "@/lib/api/open-meteo";
import { cn } from "@/lib/utils";

/** What a forecast has to say about itself: that it isn't from the usual source, and whose it is. */
export function ForecastNotice({ f, className = "mb-2" }: { f: Pick<Forecast, "notice">; className?: string }) {
  return (
    f.notice && (
      <p role="status" className={cn("flex gap-2 border-l-2 border-caution pl-2.5 note text-ink", className)}>
        {f.notice}
      </p>
    )
  );
}
