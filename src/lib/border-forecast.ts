import type { Query, QueryClient } from "@tanstack/react-query";
import type { Forecast } from "./api/open-meteo";
import { in48, onOutline } from "./us-outline";

/**
 * At a border the outline has to say whether a place is in the 48 states. When it's late, the forecast doesn't wait:
 * the place counts as in them (us-outline: knownIn48), and Windsor gets the US mix. Once the outline is here such a
 * forecast is asked for again, instead of standing until the next refresh. Also one that was still on its way then.
 *
 * The query carries its place (meta): its key is rounded, and so can lie on the border's other side.
 */
export function putRightAtTheBorder(client: QueryClient): () => void {
  const cache = client.getQueryCache();
  /** Each is asked for again once at most, whatever comes back. */
  const done = new WeakSet<Query>();
  const look = (query: Query) => {
    const place = query.meta?.place as { lat: number; lon: number } | undefined;
    const taken = (query.state.data as Forecast | undefined)?.us;
    if (query.queryKey[0] !== "forecast" || !place || taken === undefined || done.has(query)) return;
    const inside = in48(place.lat, place.lon);
    if (inside === null || inside === taken) return;
    done.add(query);
    void client.invalidateQueries({ queryKey: query.queryKey, exact: true });
  };
  const offOutline = onOutline(() => cache.findAll({ queryKey: ["forecast"] }).forEach(look));
  const offCache = cache.subscribe((e) => {
    // Not what was only read from the device: it's refreshed anyway if it's old.
    if (e.type === "updated" && e.action.type === "success" && !e.action.manual) look(e.query);
  });
  return () => {
    offOutline();
    offCache();
  };
}
