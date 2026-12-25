import { translate } from "./core";
import type { Lang } from "./lang";

const ES_KIND: Record<string, string> = { Warning: "Aviso", Watch: "Vigilancia", Advisory: "Advertencia", Statement: "Comunicado" };

/** The event's name in `lang` (NWS wording, ./es/events), or as sent. */
export function eventName(lang: Lang, event: string): string {
  if (lang !== "es") return event;
  const known = translate(lang, event);
  if (known !== event) return known;
  const [, what, kind] = /^(.+) (Warning|Watch|Advisory|Statement)$/.exec(event) ?? [];
  const special = what?.startsWith("Special ") ? " especial" : "";
  // Environment Canada's: what each is about lies with the Spanish words, which only those who read them load (es/canada-events).
  const key = `of: ${special ? what!.slice(8) : what}`;
  const of = translate("es", key);
  return what && of !== key ? `${ES_KIND[kind!]}${special} de ${of}` : event;
}
