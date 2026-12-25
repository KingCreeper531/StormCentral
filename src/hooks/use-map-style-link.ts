"use client";

import { useEffect } from "react";
import { untilThere } from "@/lib/until-there";

const loadStyles = untilThere(() => import("@/store/map-style-store"));

/** Opening a shared link (`?mapstyle=…`): use the style, save it, and tidy the address. The code for it only comes with such a link, before the map's own is in. */
export function useMapStyleLink() {
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("mapstyle");
    if (!code) return;
    void loadStyles().then(({ useMapStyleStore }) => {
      useMapStyleStore.getState().importCode(code);
      const sp = new URLSearchParams(window.location.search);
      sp.delete("mapstyle");
      const q = sp.toString();
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`);
    });
  }, []);
}
