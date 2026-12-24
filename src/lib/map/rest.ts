import { leaving } from "@/hooks/poll-as";
import type { ModeId } from "@/modes/registry";
import { useAppStore } from "@/store/app-store";

/** What of a map this needs. */
interface Draws {
  triggerRepaint(): void;
}

/**
 * Keeps a map's picture as it is once someone has pressed another mode. It would go on drawing with each tile that comes
 * in, ten times a second, and the page they're waiting for is put together between those pictures. MapLibre asks for
 * every picture through `triggerRepaint`. Whoever comes back before the page is gone finds the map going on.
 */
export function restWhenLeft(map: Draws, page: ModeId): () => void {
  const goOn = () => {
    if (!Object.hasOwn(map, "triggerRepaint")) return;
    Reflect.deleteProperty(map, "triggerRepaint");
    map.triggerRepaint();
  };
  const look = () => {
    if (leaving(page)) map.triggerRepaint = () => {};
    else goOn();
  };
  look();
  return useAppStore.subscribe(look);
}
