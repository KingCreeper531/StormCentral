"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useKnownAlerts, useLocalAlerts, useForecast } from "@/hooks/queries";
import { HttpError } from "@/lib/api/http";
import { isExample } from "@/lib/first-visit";
import { useFormat } from "@/hooks/use-format";
import { useNow } from "@/hooks/use-now";
import { useT } from "@/lib/i18n/use-t";
import { useWatchConfig } from "@/components/alerts/alert-checks";
import { canadaLangOf } from "@/lib/canada-details";
import { deviceLangs } from "@/lib/i18n/lang";
import { desktopBridge, type TrayStatus } from "@/lib/native/desktop";
import { topWarning, trayWords, type Badge } from "@/lib/native/tray-words";
import { watchUnsent } from "@/lib/native/unsent";
import { WATCH_NOTE_KEY, type WatchNote } from "@/lib/native/watch-note";
import { useAppStore } from "@/store/app-store";

/** Drawn at 32 px: the 2x form of a 16 px tray icon. */
const ICON_PX = 32;
const OUTLINE_PX = 4;
const iconCache = new Map<string, string>();

/** Badge colours: red for tornado and emergencies, orange for other warnings. */
const BADGE = { red: "#ff3b30", orange: "#ff9f0a" } as const;

/**
 * The temperature as a tray icon: bold white digits with a dark outline on a
 * transparent background, so it reads on light and dark taskbars. Digits are
 * fitted to the width, then stretched up to 1.35x vertically for legibility
 * once Windows shows the icon at 16 px.
 */
function temperatureIcon(label: string, badge: Badge | null = null): string | undefined {
  const key = `${label}|${badge ?? ""}`;
  const cached = iconCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = ICON_PX;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;

  const font = (px: number) => `700 ${px}px "Segoe UI", system-ui, sans-serif`;
  const room = ICON_PX - OUTLINE_PX;
  let px = 28;
  ctx.font = font(px);
  const width = ctx.measureText(label).width;
  if (width > room) {
    px = Math.floor((px * room) / width);
    ctx.font = font(px);
  }
  const m = ctx.measureText(label);
  const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  const stretch = height > 0 ? Math.min(1.35, room / height) : 1;

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.lineWidth = OUTLINE_PX;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
  ctx.fillStyle = "#ffffff";
  // Centre the ink box vertically, in the stretched coordinate space.
  ctx.setTransform(1, 0, 0, stretch, 0, 0);
  const baseline = (ICON_PX / stretch + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  ctx.strokeText(label, ICON_PX / 2, baseline);
  ctx.fillText(label, ICON_PX / 2, baseline);

  // An active warning: a coloured dot in the top-right corner, outlined so it reads on any taskbar.
  if (badge) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.arc(ICON_PX - 7, 7, 6, 0, Math.PI * 2);
    ctx.fillStyle = BADGE[badge];
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
    ctx.fill();
    ctx.stroke();
  }

  const url = canvas.toDataURL("image/png");
  iconCache.set(key, url);
  return url;
}

/**
 * Desktop app only: keeps the tray icon and tooltip on the current
 * temperature and conditions at the selected location, in the user's units.
 * An active warning there adds a red or orange dot to the icon and leads the
 * tooltip ("Tornado Warning until 4:30 PM"). Sends an update only when what
 * the tray shows would change. Renders nothing.
 */
export function DesktopTray() {
  const t = useT();
  const forecast = useForecast();
  const asked = useLocalAlerts();
  const { here: alerts } = useKnownAlerts(asked);
  // Until then the icon stays as it is, with the warning that the app's watcher or the page before gave it: the temperature alone would take that away.
  // (400: nobody warns there.)
  const known = !!asked.data || alerts.length > 0 || (asked.error instanceof HttpError && asked.error.status === 400);
  const location = useAppStore((s) => s.location);
  const example = isExample(location);
  const fmt = useFormat();
  const h24 = useAppStore((s) => s.clock === "24");
  const lastSent = useRef("");

  // Placeholder data is the previous location's forecast; wait for the real one.
  const current = forecast.isPlaceholderData ? undefined : forecast.data?.current;
  const tempC = current?.temp ?? null;
  const code = current?.code ?? null;
  const hasData = current !== undefined;

  // Re-checked every minute, so an expired warning drops off even between alert refreshes.
  const now = useNow(60_000);
  const warning = useMemo(() => (example ? null : topWarning(alerts, now)), [alerts, now, example]);

  const status = useMemo(
    () => (hasData && known ? trayWords({ place: location, tempC, code, warning, now, unit: fmt.units.temp, h24, t }) : null),
    [hasData, known, tempC, code, fmt, warning, now, h24, location, t],
  );

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge || !status) return;
    const key = `${status.label ?? ""}\n${status.badge ?? ""}\n${status.text}\n${status.tooltip}`;
    if (key === lastSent.current) return;
    lastSent.current = key;
    const next: TrayStatus = { text: status.text, tooltip: status.tooltip };
    const icon = status.label ? temperatureIcon(status.label, status.badge) : undefined;
    if (icon) next.iconDataUrl = icon;
    // The Mac menu bar shows text, not the drawn icon, so the warning dot travels separately too.
    if (status.badge) next.badge = status.badge;
    bridge.setTrayStatus(next);
  }, [status]);

  useWatchNote();
  return null;
}

/** Keeps what the app's watcher goes by while the page is put away (lib/native/watch-note) as the settings are now. */
function useWatchNote() {
  const cfg = useWatchConfig();
  const t = useT();
  const { location, units, clock, forecastSource, googleKey, radiusKm, riverGauges, followLocation } = useAppStore();
  const note = useMemo(
    (): WatchNote | null =>
      cfg && {
        v: 1,
        watch: cfg.settings.enabled ? cfg : null,
        canadaLang: canadaLangOf(cfg.settings.canadaLang, deviceLangs()),
        tray: { place: location, example: isExample(location), unit: units.temp, h24: clock === "24", source: forecastSource, googleKey: forecastSource === "google" ? googleKey.trim() : "" },
        lang: t.lang,
        appTells: !!desktopBridge()?.notifications,
        follows: followLocation && location.source === "gps",
        gauges: { radiusKm, picks: riverGauges },
      },
    [cfg, location, units.temp, clock, forecastSource, googleKey, radiusKm, riverGauges, followLocation, t.lang],
  );
  const [unsent, setUnsent] = useState(false);
  useEffect(() => watchUnsent(setUnsent), []);
  useEffect(() => {
    if (!note) return;
    try {
      // Without it the app keeps the page, and with it what somebody has begun to write.
      if (unsent) localStorage.removeItem(WATCH_NOTE_KEY);
      else localStorage.setItem(WATCH_NOTE_KEY, JSON.stringify(note));
    } catch {
      /* storage full or blocked: the app keeps the page then, as it did before */
    }
  }, [note, unsent]);
}
