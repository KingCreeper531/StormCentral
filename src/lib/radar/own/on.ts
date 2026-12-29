import { ownTimesUrl, type OwnSourceId } from "./tiles";

let asked: Promise<readonly OwnSourceId[]> | null = null;
/** Which countries' pictures our server makes (ABROAD_RADAR, server/own-radar/service.ts). Asked once; again only when there was no answer. */
export function ownOn(): Promise<readonly OwnSourceId[]> {
  asked ??= fetch(ownTimesUrl("on", 60) ?? "/api/radar/intl?src=on", { signal: AbortSignal.timeout(10_000) })
    .then(async (res) => {
      if (!res.ok) throw new Error(`${res.status}`);
      return ((await res.json()) as { on: OwnSourceId[] }).on;
    })
    .catch((err: unknown) => {
      asked = null;
      throw err;
    });
  return asked;
}
