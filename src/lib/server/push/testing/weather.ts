/** For tests: a weather service with messages that come out at their own time, asked the way api.weather.gov is. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { NwsMessage } from "../news";

/** `out`: when it reaches the list, if that is later than the time it carries. */
export type Coming = NwsMessage & { out?: number; properties: { replacedAt?: string } };

const eventOf = (m: NwsMessage) => /^\/O\.\w+\.([\w.]+)\./.exec(m.properties.parameters?.VTEC?.[0] ?? "")?.[1];

const at = (time: string | null | undefined) => (time ? Date.parse(time) : NaN);

export async function weatherService(now: () => number) {
  const service = {
    base: "",
    messages: [] as Coming[],
    zones: {} as Record<string, unknown>,
    /** Iowa State's list. */
    others: [] as object[],
    /** What to do in place of an answer: a status, half of the text, or nothing at all. */
    trouble: null as null | ((path: string) => number | "half" | "silent" | null),
    asked: [] as string[],
    close: () => new Promise<void>((r) => (server.close(() => r()), server.closeAllConnections())),
  };

  const arrived = () => {
    const known = service.messages.filter((m) => (m.out ?? at(m.properties.sent)) <= now());
    // A message says that it was replaced only once it has been.
    return known.map((m): NwsMessage => (at(m.properties.replacedAt) > now() ? { ...m, properties: { ...m.properties, replacedBy: undefined } } : m));
  };
  const list = (url: URL) => {
    const all = arrived();
    if (url.pathname === "/alerts/active") {
      // Only the last about a storm, and of the others those that no later one names.
      // (one that cancels a part comes together with the one for the rest).
      const cancels = (m: NwsMessage) => m.properties.messageType === "Cancel";
      const last = new Map(all.toSorted((a, b) => at(a.properties.sent) - at(b.properties.sent) || Number(cancels(b)) - Number(cancels(a))).map((m) => [eventOf(m), m]));
      const named = new Set(all.flatMap((m) => (m.properties.references ?? []).map((r) => r.identifier)));
      const listed = (m: NwsMessage) => !named.has(m.properties.id!) && !(m.geometry && eventOf(m) && last.get(eventOf(m)) !== m);
      return { features: all.filter((m) => !cancels(m) && listed(m) && (at(m.properties.ends) || at(m.properties.expires)) > now()) };
    }
    const from = at(url.searchParams.get("start"));
    const limit = Number(url.searchParams.get("limit"));
    const skip = Number(url.searchParams.get("cursor"));
    const since = all.filter((m) => at(m.properties.sent) >= from).sort((a, b) => at(b.properties.sent) - at(a.properties.sent));
    url.searchParams.set("cursor", String(skip + limit));
    return { features: since.slice(skip, skip + limit), pagination: { next: url.href } };
  };

  const server = createServer((req, res) => {
    const url = new URL(req.url!, service.base);
    service.asked.push(req.url!);
    const trouble = service.trouble?.(url.pathname);
    if (trouble === "silent") return;
    if (typeof trouble === "number") return void res.writeHead(trouble, { "Retry-After": "7" }).end("{}");
    const zone = service.zones[url.pathname.slice("/zones/".length)];
    const body = url.pathname.startsWith("/alerts") ? list(url) : url.pathname === "/others" ? { features: service.others } : zone ? { geometry: zone } : null;
    if (!body) return void res.writeHead(404).end("{}");
    const text = JSON.stringify(body);
    res.writeHead(200, { "Content-Type": "application/geo+json" }).end(trouble === "half" ? text.slice(0, text.length / 2) : text);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  service.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return service;
}
