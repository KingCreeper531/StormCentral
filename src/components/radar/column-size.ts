import { useMediaQuery } from "@/hooks/use-media-query";

/** Viewports this short (a phone on its side): one-row time bar, and the column starts hidden. */
export const SHORT_QUERY = "(max-height: 520px)";

/** The radar's column on a desktop, as wide while its code is still loading (shell/app-shell) as after. Wider with larger text, as far as the map can spare it. */
export function useColumnWidth(): string {
  const short = useMediaQuery(SHORT_QUERY);
  const large = useMediaQuery("(min-width: 1280px)");
  const medium = useMediaQuery("(min-width: 1024px)");
  return short ? "300px" : `max(${large ? "372px" : medium ? "340px" : "320px"}, min(23.25rem, 36vw))`;
}

/** Whether a full slab would leave too little of the column. */
export const useLowColumn = () => useMediaQuery("(max-height: 799px)");
