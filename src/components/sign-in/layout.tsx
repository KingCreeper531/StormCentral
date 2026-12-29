"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/use-t";

/** The picture comes once the page itself is all there: on a slow line it would share the line with what the form needs. */
function useLoaded() {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const yes = () => setLoaded(true);
    if (document.readyState !== "complete") {
      window.addEventListener("load", yes, { once: true });
      return () => window.removeEventListener("load", yes);
    }
    // Coming from another page of the app, that was long ago: after this one is drawn.
    const id = setTimeout(yes);
    return () => clearTimeout(id);
  }, []);
  return loaded;
}

/** Only the theme's own one is fetched, and only once it's wanted. */
const STORM = `.sign-in-storm{background:28% -38px/640px auto no-repeat;opacity:0;transition:opacity .2s}
.sign-in-storm[data-on]{opacity:1;background-image:url(/broadcast/storm-light.webp)}
[data-theme="dark"] .sign-in-storm[data-on]{background-image:url(/broadcast/storm-dark.webp)}
@media (min-width:48rem),(min-width:40rem) and (max-height:26.25rem){.sign-in-storm{background-size:cover;background-position:42% 0}}`;

/**
 * The pages somebody signs in on, like Radar: the form in a column of the frame's colours, a storm beside it. On a phone
 * the storm is a strip above, until a keyboard or a phone on its side leaves no room for it. In the page's order the form
 * comes first, so that a keyboard and a screen reader get to it before the picture's line.
 */
export function SignInLayout({ children, long = false }: { children: React.ReactNode; /** So many fields that a small phone has no room for the strip: its button has to be in view. */ long?: boolean }) {
  const t = useT();
  const loaded = useLoaded();
  return (
    <div className="flex min-h-[calc(100dvh-var(--topbar-h)-var(--tabbar-h)-var(--red-h,0px))] max-md:flex-col">
      <div className="on-frame grow pr-[max(1rem,env(safe-area-inset-right))] pb-8 pl-[max(1rem,var(--safe-l))] max-md:pt-5 md:w-[27.5rem] md:max-w-[60%] md:shrink-0 md:grow-0 md:px-10 md:pt-12 md:[@media(max-height:500px)]:pt-5">
        <div className="mx-auto max-w-[25rem]">{children}</div>
      </div>
      {/* Culbertson's storm of May 17, 2019, as Broadcast's samples show it (lib/broadcast/sample.ts). */}
      <div className={`relative overflow-hidden bg-[#fafaf8] in-data-[theme=dark]:bg-black max-md:order-first max-md:h-28 max-md:shrink-0 md:grow ${long ? "max-md:[@media(max-height:800px)]:hidden" : "max-md:[@media(max-height:600px)]:hidden"}`}>
        <style href="sign-in-storm" precedence="low">{STORM}</style>
        <div aria-hidden className="sign-in-storm absolute inset-0" data-on={loaded || undefined} />
        <p className="absolute inset-x-0 bottom-0 flex flex-wrap justify-between gap-x-3 bg-[var(--overlay-bg)] px-2 py-0.5 text-[0.6875rem] leading-4 text-ink-2 md:px-3 md:py-1.5 md:text-xs md:leading-4">
          <span className="text-ink">{t("Storm near Culbertson, Nebraska, May 17, 2019")}</span>
          <span>{t("Map © {map}, radar NOAA", { map: "OpenStreetMap, CARTO" })}</span>
        </p>
      </div>
    </div>
  );
}
