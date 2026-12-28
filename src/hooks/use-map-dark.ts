import { isDarkBasemap, resolveBasemap } from "@/lib/map/style";
import { useMapStyleStore } from "@/store/map-style-store";
import { useResolvedTheme } from "./use-resolved-theme";

/** Whether the map is a dark one: Map style can say light or streets while the app is dark. */
export function useMapDark(): boolean {
  const theme = useResolvedTheme();
  return isDarkBasemap(resolveBasemap(useMapStyleStore((s) => s.style.basemap), theme));
}
