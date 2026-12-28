import { TriangleAlert } from "lucide-react";
import { useT } from "@/lib/i18n/use-t";

/** Environment Canada's list of warnings for its coasts and lakes didn't come or is old, or it doesn't look after this water now: silence would read as none. */
export function NoSeaWarnings() {
  const t = useT();
  return (
    <div className="mb-5 flex items-start gap-2 border-l-[3px] border-caution py-1 pl-3 text-sm text-ink">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-caution" aria-hidden />
      <p className="min-w-0">
        {t("We don't have Environment Canada's warnings for the water. Look there before you go out:")}{" "}
        <a href="https://weather.gc.ca/marine/" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
          weather.gc.ca/marine
        </a>
      </p>
    </div>
  );
}
