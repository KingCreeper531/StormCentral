import { holdPage } from "@/lib/keep-view";
import { unsaved } from "./layer-draft";
import { useProStore, type LayerDraft, type WarnDraft } from "./pro-store";

/** Somebody's work in the Pro workspace that is nowhere but in this page: a warning drawn by hand, a radar layer with changes. */
export const isBegun = ({ warnDraft: w, layerDraft }: { warnDraft: WarnDraft; layerDraft: LayerDraft | null }) =>
  !!w.polygon || !!w.motion || !!w.editing || !!w.notes.trim() || unsaved(layerDraft);

let letGo: (() => void) | null = null;
let watched = false;
/** Holds the page for as long as there is any, also after somebody went to another part of the app: both are still there on the way back. */
export function holdBegun(): void {
  if (watched) return;
  watched = true;
  const look = (s: Parameters<typeof isBegun>[0]) => {
    if (isBegun(s)) letGo ??= holdPage();
    else {
      letGo?.();
      letGo = null;
    }
  };
  look(useProStore.getState());
  useProStore.subscribe(look);
}
