/** The radars outside the US and Canada, for a map: Italy's are among them only where our server makes them, or Europe's picture would leave a hole there. */
import { addRadars } from "./intl";
import { FAR, WITH_ITALY } from "./intl-table";
import { ownTimesUrl } from "./own/tiles";

const WAIT_MS = 2_500;

/** Whether the server makes Italy's. When it doesn't say: not. */
async function italyOn(): Promise<boolean> {
  try {
    const res = await fetch(ownTimesUrl("on", 10) ?? "/api/radar/intl?src=on", { signal: AbortSignal.timeout(WAIT_MS) });
    return res.ok && ((await res.json()) as { on?: string[] }).on?.includes("italy") === true;
  } catch {
    return false;
  }
}

export async function arrive() {
  addRadars((await italyOn()) ? { ...FAR, ...WITH_ITALY } : FAR);
}
