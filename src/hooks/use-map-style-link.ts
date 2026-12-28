"use client";

import { useEffect } from "react";
import { untilThere } from "@/lib/until-there";

const load = untilThere(() => import("@/lib/map-style-link"));

/** Opening a shared link (`?mapstyle=…`): see lib/map-style-link. */
export function useMapStyleLink() {
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("mapstyle");
    if (code) void load().then((m) => m.takeMapStyle(code));
  }, []);
}
