/** The radar pictures of other countries that the Pro page has as products of their own, whatever the map shows (intl.ts). Germany's terms (dwd.de/copyright, read December 28, 2026): all DWD's freely available geodata services under CC BY 4.0, with its name. */
import { INTL_RADARS, type IntlRadar, type IntlRadarId } from "./intl";
import { FAR } from "./intl-table";

/** Italy's is on the map only, where its credit and license stand beside it. */
export type ProRadarId = Exclude<IntlRadarId, "italy">;

export const PRO_RADARS: Record<ProRadarId, IntlRadar> = { eccc: INTL_RADARS.eccc, ...FAR };

export const isProRadarId = (v: unknown): v is ProRadarId => typeof v === "string" && Object.hasOwn(PRO_RADARS, v);
