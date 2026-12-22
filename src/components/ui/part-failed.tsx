import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { Button } from "./button";

/** In the place of a part of the page whose code couldn't be fetched (hooks/use-part). */
export function PartFailed({ text, onRetry, className }: { /** Translated: what couldn't be loaded. */ text: string; onRetry: () => void; className?: string }) {
  const t = useT();
  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center gap-3 p-4 text-center", className)}>
      <p className="max-w-sm text-sm leading-snug text-pretty text-ink">{text}</p>
      <Button onClick={onRetry} className="pointer-coarse:min-h-11">
        {t("Try again")}
      </Button>
    </div>
  );
}
