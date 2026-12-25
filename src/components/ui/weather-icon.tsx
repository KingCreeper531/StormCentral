"use client";

import { useSyncExternalStore } from "react";
import { usePart } from "@/hooks/use-part";
import { iconUrl } from "@/lib/weather/wmo";
import { cn } from "@/lib/utils";

/** Whether the active theme asks for dot-grid icons (<html data-icons="dot">, set by providers and the boot script). */
function subscribeIcons(onChange: () => void) {
  const mo = new MutationObserver(onChange);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-icons"] });
  return () => mo.disconnect();
}
const dotSnapshot = () => document.documentElement.dataset.icons === "dot";

/** Their code comes with the theme: nobody else loads it. */
const loadDots = () => import("./dot-weather-icon").then((m) => m.IconDots);

/**
 * Makin-Things weather icon. Rendered through <img> on purpose: each SVG
 * carries its own CSS keyframes and ids, and <img> sandboxes them so dozens
 * of animated icons never collide in the document. Themes with "icons": "dot"
 * get flat dot-grid icons instead (lib/weather/dot-icons), in the text colour.
 */
export function WeatherIcon({
  name,
  size = 48,
  animated = true,
  label,
  className,
  fluid = false,
}: {
  name: string;
  size?: number;
  animated?: boolean;
  label?: string;
  className?: string;
  /** Let `className` control the rendered width (responsive sizes). */
  fluid?: boolean;
}) {
  const dots = useSyncExternalStore(subscribeIcons, dotSnapshot, () => false);
  const { Part: Dots, failed } = usePart(loadDots, dots);
  // Without them the usual icon says it: a gap would say nothing.
  if (dots && !failed) {
    return (
      <svg
        viewBox="0 0 15 11"
        width={size}
        height={Math.round(size * 0.75)}
        role={label ? "img" : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
        className={cn("pointer-events-none shrink-0 select-none", className)}
        style={fluid ? { height: "auto" } : { width: size, height: "auto" }}
      >
        {Dots && <Dots name={name} />}
      </svg>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={iconUrl(name, animated)}
      width={size}
      height={Math.round(size * 0.75)}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      draggable={false}
      decoding="async"
      className={cn("pointer-events-none shrink-0 select-none", className)}
      style={fluid ? { height: "auto" } : { width: size, height: "auto" }}
    />
  );
}
