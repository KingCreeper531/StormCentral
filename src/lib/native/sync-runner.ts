/** Android only: what the page hands the background runner. Apart from ./runner-bridge, since the forecast's code is behind it, which nobody's warnings need. */
import type { WatchConfig } from "../alerting/types";
import type { WidgetSnapshot } from "../alerting/widget";
import { canadaLangOf } from "../canada-details";
import { deviceLangs } from "../i18n/lang";
import { STORED_KEY, type StoredForecast } from "../stored-forecast";
import { forEveryApp, runner, RUNNER_LABEL, writeShared } from "./runner-bridge";

export async function syncRunner(watch: WatchConfig, itsWidget: WidgetSnapshot | null, itsForecast: StoredForecast | null = null) {
  // Android's own checks can't tell which languages the page goes by: every copy says it, or Canada's warnings come in English again.
  const config = { ...watch, settings: { ...watch.settings, canadaLang: canadaLangOf(watch.settings?.canadaLang, deviceLangs()) } };
  const [widget, forecast] = [forEveryApp(itsWidget), forEveryApp(itsForecast)];
  const entries: Record<string, string> = { config: JSON.stringify(config) };
  // First, so a widget redrawn for the new snapshot finds its forecast too.
  if (forecast) entries[STORED_KEY] = JSON.stringify(forecast);
  if (widget) entries.widget = JSON.stringify(widget);
  const direct = writeShared(entries);
  const viaRunner = (await runner()).BackgroundRunner.dispatchEvent({ label: RUNNER_LABEL, event: "sync", details: { config, widget, forecast } });
  // Either path is enough; only fail when both do.
  const [a, b] = await Promise.allSettled([direct, viaRunner]);
  if (a.status === "rejected" && b.status === "rejected") throw a.reason;
}
