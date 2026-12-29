import { CircleAlert } from "lucide-react";
import type { LayerSaid } from "@/components/radar/loop-context";

/** What a layer says of itself on the map: which picture is on, or that nothing of it is there. */
export function saidNote({ text, failed, more }: { text: string; /** Nothing of it is on the map: that mustn't pass for "nothing there". */ failed?: boolean; more?: React.ReactNode }): LayerSaid {
  return failed ? (
    <p role="status" className="overlay flex items-start gap-2 px-3 py-2 text-[min(0.75rem,16px)] leading-[1.33] text-ink-2">
      <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
      {text}
    </p>
  ) : (
    <p className="overlay px-2.5 py-1 text-xs text-ink-2 tabular max-[24rem]:max-w-[8.5rem]!">
      {text}
      {more}
    </p>
  );
}
