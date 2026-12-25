import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { HttpError } from "../api/http";
import { hearDate, moment } from "../device-clock";
import { USER_AGENT, type UpstreamTextTransport, type UpstreamTransport } from "../feeds/upstream";

/**
 * The phone's read timeout begins anew with every byte: an answer that only trickles in on a weak line would never end, and
 * everybody who asks for the same later would wait for it (feeds/cache.ts). A slow one gets twice the time in all.
 */
function inAll<T>(answer: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => (timer = setTimeout(() => no(new DOMException("The answer takes too long", "TimeoutError")), 2 * timeoutMs)));
  return Promise.race([answer, late]).finally(() => clearTimeout(timer));
}

/**
 * Upstream requests through the platform's HTTP stack instead of the
 * WebView. NWS, SPC, USGS and CelesTrak don't all send CORS headers, and
 * native requests aren't subject to CORS (they can also carry the
 * User-Agent NWS asks for).
 */
export const nativeTransport: UpstreamTransport = async (url, { headers, timeoutMs }) => {
  const sentAt = moment();
  const res = await inAll(CapacitorHttp.get({ url, headers: { ...headers, "User-Agent": USER_AGENT }, responseType: "json", connectTimeout: timeoutMs, readTimeout: timeoutMs }), timeoutMs);
  if (res.status < 200 || res.status >= 300) throw new HttpError(`Upstream ${res.status} for ${new URL(url).host}`, res.status, url);
  // Here there's no server of ours to say what time it is, and the weather service does.
  const said = new Headers(res.headers);
  if (new URL(url).host === "api.weather.gov" && !Number(said.get("age"))) hearDate(said.get("date"), sentAt);
  // Android only auto-parses `application/json`; GeoJSON and friends arrive as text.
  return typeof res.data === "string" ? JSON.parse(res.data) : res.data;
};

/** The same for text bodies (upstreamText's `noCors` hosts, e.g. NDBC). */
export const nativeTextTransport: UpstreamTextTransport = async (url, { headers, timeoutMs }) => {
  const res = await inAll(CapacitorHttp.get({ url, headers, responseType: "text", connectTimeout: timeoutMs, readTimeout: timeoutMs }), timeoutMs);
  if (res.status < 200 || res.status >= 300) throw new HttpError(`Upstream ${res.status} for ${new URL(url).host}`, res.status, url);
  return typeof res.data === "string" ? res.data : String(res.data ?? "");
};

export const hasNativeHttp = () => Capacitor.isNativePlatform();
