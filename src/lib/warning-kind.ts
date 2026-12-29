/**
 * What kind of warning an alert is and which of two is the more dangerous. Apart from the words for each kind
 * (warning-advice.ts): the zones on the map go by this too, and don't need those.
 */
import { alertCategory } from "./alerts";
import type { WeatherAlert } from "./api/types";
import type { CivilOrder } from "./civil-orders";

/** Whether it's an order now, not one taken back. */
export const isOrdered = (a: { order?: { is: CivilOrder } | null }): boolean => (a.order?.is ?? "lifted") !== "lifted";

/** Warnings that need different things from people. */
export type WarningKind = "tornado" | "wind" | "thunderstorm" | "flashFlood" | "flood" | "squall" | "dust" | "marine" | "tsunami" | "hurricane" | "surge" | "official" | "watch" | "other";

/** (A civil emergency message is only a statement by its name.) */
export const categoryOf = (a: Pick<WeatherAlert, "event" | "category" | "order">) => a.category ?? (isOrdered(a) ? "warning" : alertCategory(a.event));

export type Named = Pick<WeatherAlert, "event" | "category" | "tags" | "advice" | "order">;

/**
 * What kind of advice an alert needs, from its name: also Canada's ("Severe
 * Thunderstorm Warning") and Germany's ("Extreme thunderstorm warning (DWD)").
 * A tornado watch is a watch: nobody has to take cover for one.
 */
export function warningKind(a: Named): WarningKind {
  if (a.advice?.kind) return a.advice.kind;
  if (isOrdered(a)) return "official";
  const category = categoryOf(a);
  // An emergency can also be sent as a statement updating the warning.
  if (a.tags.includes("TORNADO EMERGENCY")) return "tornado";
  if (category === "watch") return "watch";
  const e = a.event;
  if (a.tags.includes("FLASH FLOOD EMERGENCY") && !/tornado/i.test(e)) return "flashFlood";
  if (category !== "warning") return "other";
  if (/tornado/i.test(e)) return "tornado";
  if (/extreme wind/i.test(e)) return "wind";
  if (/special marine/i.test(e)) return "marine";
  if (/thunderstorm/i.test(e)) return "thunderstorm";
  if (/flash flood/i.test(e)) return "flashFlood";
  if (/flood/i.test(e)) return "flood";
  if (/snow ?squall/i.test(e)) return "squall";
  if (/dust storm/i.test(e)) return "dust";
  if (/tsunami/i.test(e)) return "tsunami";
  if (/storm surge/i.test(e)) return "surge";
  if (/^(hurricane|typhoon) warning/i.test(e)) return "hurricane";
  if (/evacuation|shelter in place|civil (danger|emergency)|nuclear|radiological|hazardous materials|law enforcement|^fire warning/i.test(e)) return "official";
  return "other";
}

/** Storms are likely in the hours to come, whatever a forecast has for the place. In Android: `WarningRules.watches`. */
export const isStormWatch = (a: Pick<WeatherAlert, "event">) => /^(tornado|severe thunderstorm) watch$/i.test(a.event);

/** A tornado seen, a "particularly dangerous situation" or a tornado emergency: minutes count, more than for any flood. */
export const isTornadoNow = (a: Named) => warningKind(a) === "tornado" && a.tags.some((x) => x === "OBSERVED" || x === "PDS" || x === "TORNADO EMERGENCY");

/** The order of every list that goes by danger, as a number. (No rank comes near a thousand.) */
export const dangerRank = (a: Named & { rank: number }) => (isTornadoNow(a) ? 1_000 : 0) + a.rank;
