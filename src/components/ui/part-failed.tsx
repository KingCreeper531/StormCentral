import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { Button } from "./button";

/** In the place of a part of the page whose code couldn't be fetched (hooks/use-part). */
export function PartFailed({ text, gone = false, onRetry, className }: { /** Translated: what couldn't be loaded. */ text: string; /** The page is from an older version whose files the server no longer has. */ gone?: boolean; onRetry: () => void; className?: string }) {
  const t = useT();
  return (
    <div role="alert" data-says-old={gone || undefined} className={cn("flex flex-col items-center justify-center gap-3 p-4 text-center", className)}>
      <p className="max-w-sm text-sm leading-snug text-pretty text-ink">{gone ? t("There's a new version of Storm Central. Reload the page to go on.") : text}</p>
      <Button onClick={gone ? () => window.location.reload() : onRetry} className="pointer-coarse:min-h-11">
        {gone ? t("Reload") : t("Try again")}
      </Button>
    </div>
  );
}
