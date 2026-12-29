"use client";

import { Bell } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { desktopBridge } from "@/lib/native/desktop";
import { outsideUs } from "@/lib/outside-us";
import { useWebPush } from "@/lib/push/web-push";
import { isSameSpot } from "@/lib/same-spot";
import { cn } from "@/lib/utils";
import { usePlaceName } from "../shell/place-header";
import Link from "../ui/link";
import { useCanCome } from "./can-come";
import { useClosingQuits } from "./use-permission";

const GAP_PX = 10;

/**
 * Beside "No warnings for Boston": notifications are on for that town. In room that's free anyway, so it never costs a
 * line: in full, else short, else the bell alone, else not at all. For another town than the one on the screen ./warn-line has a sentence.
 */
export function OnSign() {
  const t = useT();
  const { example, shown, native, watched, lacks } = useCanCome();
  const name = usePlaceName();
  const closingQuits = useClosingQuits();
  const pushed = useWebPush(({ state }) => !!state?.registered && !state.problem);
  if (lacks || example || !watched.some((p) => isSameSpot(p, shown))) return null;
  // "We'll notify you" is a promise for later too: only where something does it while the app is closed.
  const later = native || (desktopBridge() ? !closingQuits : pushed && !outsideUs(shown));
  return <Sign label={t("Notifications are on for {place}. Settings", { place: name })} words={[t("Notifications are on"), ...(later ? [t("We'll notify you")] : []), ""]} />;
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
