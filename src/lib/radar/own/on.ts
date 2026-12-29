import { ownTimesUrl, type OwnSourceId } from "./tiles";

/** The program that makes them rests for a while: there are some, but not now. */
export class Resting extends Error {}

let asked: Promise<readonly OwnSourceId[]> | null = null;
/** Which countries' pictures our server makes (ABROAD_RADAR, server/own-radar/service.ts). Asked once; again only when there was no answer. */
export function ownOn(): Promise<readonly OwnSourceId[]> {
  asked ??= fetch(ownTimesUrl("on", 60) ?? "/api/radar/intl?src=on", { signal: AbortSignal.timeout(10_000) })
    .then(async (res) => {
      if (!res.ok) throw new Error(`${res.status}`);
      const said = (await res.json()) as { on?: OwnSourceId[]; resting?: boolean };
      if (said.resting || !said.on) throw new Resting();
      return said.on;
    })
    .catch((err: unknown) => {
      asked = null;
      throw err;
    });
  return asked;
}
