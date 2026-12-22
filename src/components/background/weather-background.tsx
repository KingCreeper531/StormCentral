"use client";

import dynamic from "next/dynamic";
import { useVividSky } from "@/hooks/use-vivid-sky";
import type { LiveSkyProps } from "./live-sky";

const LiveSky = dynamic(() => import("./live-sky").then((m) => m.LiveSky), { ssr: false });

/**
 * The live sky behind the page, for themes that ask for it ("sky": "vivid").
 * Every other theme has a flat page with nothing behind it, so nothing is
 * drawn or even loaded there; nor with `hidden`, where a map covers the
 * screen.
 *
 * It is never part of the server's markup: the sky depends on the time of day
 * and pages are rendered once, when the app is built. A sky drawn for another
 * hour made React throw the page away and draw it again on load (error 418),
 * in the wrong theme for a moment. Until it is there, globals.css paints a
 * plain sky on <html>.
 */
export function WeatherBackground({ hidden, ...sky }: LiveSkyProps & { hidden?: boolean }) {
  const vivid = useVividSky();
  return vivid && !hidden ? <LiveSky {...sky} /> : null;
}
