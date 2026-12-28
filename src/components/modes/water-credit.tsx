import { useT } from "@/lib/i18n/use-t";
import type { WeatherAlert } from "@/lib/api/types";
import { CANADA_LICENCE } from "@/lib/canada-details";

/** Whose warnings these are, where one is Environment Canada's: its licence asks for the name and a link. */
export function WaterCredit({ alerts, className }: { alerts: readonly WeatherAlert[]; className: string }) {
  const t = useT();
  if (!alerts.some((a) => a.source === "eccc")) return null;
  return (
    <p className={`note ${className}`}>
      {t("Data source: Environment and Climate Change Canada.")}{" "}
      <a href={CANADA_LICENCE} target="_blank" rel="noreferrer" className="underline underline-offset-2">
        {t("Its license")}
      </a>
    </p>
  );
}
