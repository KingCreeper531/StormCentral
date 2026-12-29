"use client";

import { Bell } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useOutlineHere } from "@/hooks/use-in48";
import { placesFor } from "@/lib/alerting/my-place";
import { watchedPlaces } from "@/lib/alerting/watch";
import { isExample } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { useUsOnly } from "@/lib/native/us-only";
import { isSameSpot } from "@/lib/same-spot";
import { cn } from "@/lib/utils";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";
import { usePlaceName } from "../shell/place-header";
import Link from "../ui/link";
import { noneCome } from "./notify-me";
import { usePermission } from "./use-permission";

const GAP_PX = 10;

/**
 * Beside "No warnings for Boston": notifications are on for that town. In room that's free anyway, so it never costs a
 * line: in full, else short, else not at all. For another town than the one on the screen ./warn-line has a sentence.
 */
export function OnSign() {
  const t = useT();
  const { settings, places: saved, hydrated } = useAlertsStore();
  const mine = useMyPlaceStore();
  const shown = useAppStore((s) => s.location);
  const name = usePlaceName();
  const { native, perm } = usePermission();
  const usOnly = useUsOnly((s) => s.usOnly);
  useOutlineHere(); // a border town is known once it's there
  const example = isExample(shown);
  const on =
    hydrated && settings.enabled && perm === "granted" && !example && !noneCome(shown, usOnly ?? native) &&
    watchedPlaces({ settings, places: placesFor({ shown, example, exampleWatched: false, settings, mine, saved, rules: [] }).places }).some((p) => isSameSpot(p, shown));
  return on && <Sign label={t("Notifications are on for {place}. Settings", { place: name })} words={[t("Notifications are on"), t("We'll notify you")]} />;
}

function Sign({ label, words }: { label: string; words: string[] }) {
  const ref = useRef<HTMLAnchorElement>(null);
  /** Which of the words fits; past the last: none does. */
  const [fits, setFits] = useState(words.length);
  const said = words.join();
  useLayoutEffect(() => {
    const sign = ref.current;
    const title = sign?.parentElement;
    if (!sign || !title) return;
    const look = () => {
      const text = document.createRange();
      text.setStart(title, 0);
      text.setEndBefore(sign);
      // One in two lines has no room beside its first, and none is made.
      const lines = [...text.getClientRects()];
      const free = title.getBoundingClientRect().right - Math.max(...lines.map((r) => r.right)) - GAP_PX;
      const one = lines.every((r) => Math.abs(r.top - lines[0]!.top) < 2);
      const first = [...sign.querySelectorAll("[data-size]")].findIndex((e) => e.getBoundingClientRect().width <= free);
      setFits(one && first >= 0 ? first : words.length);
    };
    look();
    const watch = new ResizeObserver(look);
    watch.observe(title);
    return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [said, label]);
  const none = fits >= words.length;
  return (
    <Link
      ref={ref}
      href="/alerts#my-place"
      aria-label={label}
      data-warn-sign
      className={cn("absolute top-0 right-0 font-medium text-ink-2 before:absolute before:-inset-x-2 before:-inset-y-3 before:content-[''] hover:text-ink print:hidden", none && "invisible")}
    >
      {words.map((word, i) => (
        <span key={word} data-size className={cn("flex items-center gap-1.5 text-[0.8125rem] leading-[1.1875rem] whitespace-nowrap", i !== fits && "invisible absolute top-0 right-0")}>
          <Bell className="size-[0.9375rem] shrink-0" aria-hidden />
          {word}
        </span>
      ))}
    </Link>
  );
}
