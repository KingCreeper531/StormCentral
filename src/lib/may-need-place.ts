import { isExample, type Watching } from "./first-visit";
import type { AppLocation } from "@/store/app-store";

/** Whether the settings as they lie in storage say that notifications are on and there's no place but the example: then the question for one will be asked. */
export function mayNeedPlace(app: string | null, alerts: string | null): boolean {
  try {
    const place = app && (JSON.parse(app) as { state?: { location?: Pick<AppLocation, "source"> } }).state?.location;
    return !!alerts && (!place || isExample(place)) && (JSON.parse(alerts) as { state?: Partial<Watching> }).state?.settings?.enabled === true;
  } catch {
    return false;
  }
}
