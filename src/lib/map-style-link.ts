import { useMapStyleStore } from "@/store/map-style-store";

/** A shared link's style (`?mapstyle=…`): used and saved, and the address tidied. This code only comes with such a link (app-shell), before the map's own is in. */
export function takeMapStyle(code: string): void {
  useMapStyleStore.getState().importCode(code);
  const sp = new URLSearchParams(window.location.search);
  sp.delete("mapstyle");
  const q = sp.toString();
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`);
}
