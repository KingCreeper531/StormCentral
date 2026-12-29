import "../civil-orders-known";
import { normalizeAlert, readable, type RawAlertFeature } from "../alerts";
import type { AlertsResponse } from "../api/types";
import { archiveMaxAge, archiveTime, isoMinute } from "../radar/archive";
import { HEADERS, NWS, type AlertTextResponse } from "./alerts";
import { cached } from "./cache";
import type { IemSbwFeature } from "./iem-warnings";
import { badParams, featuresOf, upstreamJson, upstreamText } from "./upstream";

/** The parts of /api/alerts (./alerts) that a tap asks for, or a past day: no page's first list needs them. */
export async function picked(sp: URLSearchParams): Promise<AlertsResponse | AlertTextResponse> {
  if (sp.has("at")) {
    const at = archiveTime(sp.get("at"));
    if (at == null) throw badParams("at must be a time from 1995 to now");
    const ts = isoMinute(at);
    return cached(`alerts:at:${ts}`, archiveMaxAge(ts, 60) * 1000, async () => {
      const raw = await upstreamJson<{ features?: IemSbwFeature[] }>(`https://mesonet.agron.iastate.edu/geojson/sbw.geojson?ts=${ts}`, { timeoutMs: 20_000, picked: true });
      return { alerts: (await import("./iem-warnings")).parseIemWarnings(featuresOf(raw)), updated: ts };
    });
  }
  const id = sp.get("id");
  if (id) {
    // NWS CAP identifiers only ("urn:oid:2.49.0.1.840.0.<hash>.<seq>.<n>").
    if (!/^urn:oid:[0-9a-f.]+$/i.test(id) || id.length > 120) throw badParams("invalid alert id");
    // The page asks again every minute while it's open.
    return cached(`alert:${id}`, 30_000, async () => {
      const raw = await upstreamJson<RawAlertFeature>(`${NWS.replace(/\/active$/, "")}/${id}`, { headers: HEADERS, picked: true });
      const { messageType, replacedBy, replacedAt } = readable(raw)?.properties ?? {};
      return { alert: normalizeAlert(raw), text: null, replaced: messageType === "Cancel" || !!(replacedBy || replacedAt) };
    });
  }
  const product = sp.get("product")!;
  if (!/^\d{12}-[A-Z]{4}-[A-Z0-9]{6}-[A-Z0-9]{3,8}(?:-[A-Z0-9]{3})?$/.test(product)) throw badParams("invalid product id");
  return cached(`product:${product}`, 3_600_000, async () => ({ alert: null, text: (await upstreamText(`https://mesonet.agron.iastate.edu/api/1/nwstext/${product}`, { picked: true })).trim() }));
}
