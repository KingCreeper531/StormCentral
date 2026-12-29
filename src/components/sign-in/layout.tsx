"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n/use-t";

const file = () => `/broadcast/storm-${document.documentElement.dataset.theme === "dark" ? "dark" : "light"}.webp`;

/** The picture is here. It's asked for once the page itself is all there: on a slow line it would share the line with what the form needs. */
function usePicture() {
  const [here, setHere] = useState(false);
  useEffect(() => {
    let gone = false;
    const ask = () => {
      const picture = new Image();
      picture.onload = () => !gone && setHere(true);
      picture.src = file();
    };
    let id: ReturnType<typeof setTimeout> | undefined;
    // Coming from another page of the app, that was long ago: after this one is drawn.
    if (document.readyState === "complete") id = setTimeout(ask);
    else window.addEventListener("load", ask, { once: true });
    return () => {
      gone = true;
      clearTimeout(id);
      window.removeEventListener("load", ask);
    };
  }, []);
  return here;
}

const watchRoot = (changed: () => void) => {
  const watch = new MutationObserver(changed);
  watch.observe(document.documentElement, { attributeFilter: ["data-warned-here"] });
  return () => watch.disconnect();
};
/** Whether the bar with the place's warning is there (shell/red-bar): undefined until it knows. */
const useWarningBar = () => useSyncExternalStore(watchRoot, () => document.documentElement.dataset.warnedHere, () => undefined);

/**
 * Only the theme's own one is fetched. Its box is as high as the window beside the form, so that the line that says whose
 * storm it was, and when, is never out of sight. On a phone it's a strip above, unless large letters need the room.
 */
const STORM = `.sign-in-storm{background:28% -38px/640px auto no-repeat;opacity:0;transition:opacity .2s}
[data-storm="on"] .sign-in-storm{opacity:1;background-image:url(/broadcast/storm-light.webp)}
[data-theme="dark"] [data-storm="on"] .sign-in-storm{background-image:url(/broadcast/storm-dark.webp)}
@media (min-width:48rem),(min-width:40rem) and (max-height:26.25rem){.sign-in-storm{background-size:cover;background-position:42% 0}}
.sign-in{container-type:inline-size}
@media not all and (min-width:48rem){@container (width<19rem){.sign-in-picture{display:none}}}`;

/**
 * The pages somebody signs in on, like Radar: the form in a column of the frame's colours, a storm beside it. On a phone
 * the storm is a strip above, until a keyboard or a phone on its side leaves no room for it. In the page's order the form
 * comes first, so that a keyboard and a screen reader get to it before the picture's line.
 *
 * It's an old storm, and mustn't be taken for this one: never without its line, and not while the place has a warning, or
 * before that is known. Until then its room is empty, so that nothing moves under a finger.
 */
export function SignInLayout({ children, long = false }: { children: React.ReactNode; /** So many fields that a small phone has no room for the strip: its button has to be in view. */ long?: boolean }) {
  const t = useT();
  const here = usePicture();
  const warned = useWarningBar();
  const storm = warned === "yes" ? "none" : here && warned === "no" ? "on" : "wait";
  return (
    <div className="sign-in">
      <style href="sign-in-storm" precedence="low">{STORM}</style>
      <div data-storm={storm} className="flex min-h-[calc(100dvh-var(--topbar-h)-var(--tabbar-h)-var(--red-h,0px))] bg-frame max-md:flex-col">
        <div className="on-frame grow pr-[max(1rem,env(safe-area-inset-right))] pb-8 pl-[max(1rem,var(--safe-l))] max-md:pt-5 md:w-[27.5rem] md:max-w-[60%] md:shrink-0 md:grow-0 md:px-10 md:pt-12 md:[@media(max-height:500px)]:pt-5">
          <div className="mx-auto max-w-[25rem]">{children}</div>
        </div>
        {storm !== "none" && (
          // Culbertson's storm of May 17, 2019, as Broadcast's samples show it (lib/broadcast/sample.ts).
          <div
            className={`sign-in-picture relative overflow-hidden max-md:order-first max-md:h-28 max-md:shrink-0 md:sticky md:top-[var(--topbar-h)] md:h-[calc(100dvh-var(--topbar-h))] md:grow ${long ? "max-md:[@media(max-height:800px)]:hidden" : "max-md:[@media(max-height:600px)]:hidden"}`}
          >
            <div aria-hidden className="sign-in-storm absolute inset-0" />
            {storm === "on" && (
              <p className="absolute inset-x-0 bottom-0 flex flex-wrap justify-between gap-x-3 bg-[var(--overlay-bg)] px-2 py-0.5 text-[0.6875rem] leading-4 text-ink-2 md:px-3 md:py-1.5 md:text-xs md:leading-4">
                <span className="text-ink">{t("Storm near Culbertson, Nebraska, May 17, 2019")}</span>
                <span>{t("Map © {map}, radar NOAA", { map: "OpenStreetMap, CARTO" })}</span>
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
