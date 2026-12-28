"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2, RefreshCw } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { qk } from "@/hooks/queries";
import type { Forecast } from "@/lib/api/open-meteo";
import { describeSnapshot } from "@/lib/alerting/engine";
import { forEveryApp, readShared, writeShared } from "@/lib/native/runner-bridge";
import { buildWidget } from "../alerts/alert-checks";
import { useT } from "@/lib/i18n/use-t";
import { isNativeApp } from "@/lib/platform";
import { useAppStore } from "@/store/app-store";
import { rich } from "../daily/rich";
import { Button } from "../ui/button";
import { useOpenMeteoLinks } from "../ui/open-meteo-links";
import { Section } from "../ui/section";
import { Segmented } from "../ui/segmented";

const noSubscribe = () => () => {};

/**
 * Android only: saves the home-screen widget's data now and reads it back, so
 * a widget stuck on "Open Storm Central to set up" shows what's going wrong.
 */
export function WidgetPanel() {
  const native = useSyncExternalStore(noSubscribe, isNativeApp, () => false);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const background = useAppStore((s) => s.widgetBackground);
  const setBackground = useAppStore((s) => s.setWidgetBackground);
  const t = useT();
  const links = useOpenMeteoLinks();
  if (!native) return null;

  const refresh = async () => {
    setBusy(true);
    setResult(null);
    try {
      const { location: loc, units } = useAppStore.getState();
      const f = qc.getQueryData<Forecast>(qk.forecast(loc)) ?? null;
      const snap = buildWidget(qc, loc, units.temp, t.lang);
      await writeShared({ widget: JSON.stringify(forEveryApp(snap)) });
      const back = await readShared("widget");
      if (!back) throw new Error(t("saved, but reading it back returned nothing"));
      const snapshot = describeSnapshot(snap);
      setResult({
        ok: true,
        text: f
          ? t("Saved: {snapshot}. Go to the home screen to see the widget.", { snapshot })
          : t("Saved: {snapshot} (no forecast loaded yet, open Daily first). Go to the home screen to see the widget.", { snapshot }),
      });
    } catch (err) {
      setResult({ ok: false, text: t("Couldn't save widget data: {error}", { error: err instanceof Error ? err.message : String(err) }) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={t("Home-screen widgets")} subtitle={t("Show the selected location's weather and top warning")}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-ink">{t("Background")}</p>
          <p className="note">{t("Transparent shows your wallpaper behind white text.")}</p>
        </div>
        <Segmented
          ariaLabel={t("Widget background")}
          size="sm"
          value={background}
          onChange={setBackground}
          options={[
            { value: "solid", label: t("Solid") },
            { value: "transparent", label: t("Transparent") },
          ]}
        />
      </div>
      <Button size="sm" onClick={() => void refresh()} disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}
        {t("Refresh widget")}
      </Button>
      {result && (
        <p role="status" className={`mt-3 text-sm ${result.ok ? "text-ink-2" : "text-nogo"}`}>
          {result.text}
        </p>
      )}
      <p className="note mt-3">
        {t(
          "Six styles: Weather, Clock and weather, Temperature, Hourly forecast, 5-day forecast and Dot (dot-matrix type, in the style of Nothing OS). Long-press your home screen, tap Widgets, then Storm Central. They follow your theme and clock settings and update when you leave the app.",
        )}
      </p>
      <p className="note mt-2">{rich(t("The widgets' forecast: {openMeteo}, {licence}. In the US combined and adjusted by Storm Central."), links)}</p>
      <p className="note mt-2">{t("Nothing phones: on Phone (3), pick Storm Central weather in Settings → Glyph Interface → Glyph Toys to show the weather on the back. On other Nothing phones the Glyph lights flash for a warning while the app is open; for warnings while it's closed, turn on Glyph notifications for Storm Central there.")}</p>
    </Section>
  );
}
