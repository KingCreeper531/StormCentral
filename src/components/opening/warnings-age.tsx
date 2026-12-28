"use client";

import { Clock } from "lucide-react";
import { useLocalAlerts, useNationalAlerts } from "@/hooks/queries";
import type { OpeningModel } from "@/hooks/use-opening";
import { useOnline } from "@/hooks/use-online";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { fromArchive, oldestSince, serviceSilent } from "@/lib/warnings-age";
import { issuedIn } from "@/lib/weather/view";
import { useAppStore } from "@/store/app-store";
import { PAD } from "./parts";

/**
 * The words of <WarningsAge>, or null when there's nothing to say. The pages with the red bar (shell/red-bar) say them there,
 * so no two screens disagree about the same silence.
 */
export function useWarningsAge(m: OpeningModel): string | null {
  const t = useT();
  const local = useLocalAlerts();
  const national = useNationalAlerts();
  const online = useOnline();
  const lookingBack = useAppStore((s) => s.archiveAt != null);
  // Most pages don't ask for the country's list: that it failed on the radar an hour ago, or had no connection, says nothing here.
  const { data, dataUpdatedAt } = national;
  const lists = [local, national.isEnabled ? national : { data, dataUpdatedAt }];
  const since = oldestSince(lists, m.say.now);
  const archive = fromArchive(lists, m.say.now);
  if ((since === null && !archive) || lookingBack || m.opening.example || m.opening.kind === "unknown") return null;
  if (archive) return t("From the Iowa State University archive, the weather service isn't answering");
  const time = issuedIn(m.say.timeZone, since!, m.say.now, t);
  if (!online) return t("No connection, warnings as of {time}", { time });
  return serviceSilent(lists) ? t("Warnings as of {time}, the weather service isn't answering", { time }) : t("Warnings as of {time}, we can't reach the weather service from here", { time });
}

/**
 * "Warnings as of 8:41 PM, the weather service isn't answering": over what leads, while the server gives out its last
 * list or none at all, or where they're from when an archive stands in. "No connection, warnings as of 8:41 PM" when it's
 * this device that has none, and "we can't reach the weather service from here" when it may be either's fault.
 * Not beside "we can't check warnings", which says more, nor while looking back at another day. Nor over a warning whose
 * own words say when it was last checked.
 */
export function WarningsAge({ model: m }: { model: OpeningModel }) {
  const words = useWarningsAge(m);
  if (!words || m.opening.stale) return null;
  return (
    <p role="status" className={cn("on-frame flex items-start gap-2.5 border-b border-line py-2.5 text-[0.84375rem] leading-[1.1875rem] font-medium text-pretty text-ink", PAD)}>
      <Clock className="mt-px size-[1.0625rem] shrink-0 text-est" aria-hidden />
      <span className="min-w-0 break-words">{words}</span>
    </p>
  );
}
