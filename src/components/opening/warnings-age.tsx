"use client";

import { Clock } from "lucide-react";
import { useLocalAlerts, useNationalAlerts } from "@/hooks/queries";
import type { OpeningModel } from "@/hooks/use-opening";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { fromArchive, oldestSince } from "@/lib/warnings-age";
import { issuedIn } from "@/lib/weather/view";
import { useAppStore } from "@/store/app-store";
import { PAD } from "./parts";

/**
 * "Warnings as of 8:41 PM, the weather service isn't answering": over what leads, while the server gives out its last
 * list, or where they're from when an archive stands in.
 * Not beside "we can't check warnings", which says more, nor while looking back at another day.
 */
export function WarningsAge({ model: m }: { model: OpeningModel }) {
  const t = useT();
  const local = useLocalAlerts();
  const national = useNationalAlerts();
  const lookingBack = useAppStore((s) => s.archiveAt != null);
  const since = oldestSince([local, national], m.say.now);
  const archive = fromArchive([local, national], m.say.now);
  if ((since === null && !archive) || lookingBack || m.opening.kind === "unknown") return null;
  return (
    <p role="status" className={cn("on-frame flex items-start gap-2.5 border-b border-line py-2.5 text-[0.84375rem] leading-[1.1875rem] font-medium text-pretty text-ink", PAD)}>
      <Clock className="mt-px size-[1.0625rem] shrink-0 text-est" aria-hidden />
      <span className="min-w-0 break-words">{archive ? t("From the Iowa State University archive, the weather service isn't answering") : t("Warnings as of {time}, the weather service isn't answering", { time: issuedIn(m.say.timeZone, since!, m.say.now, t) })}</span>
    </p>
  );
}
