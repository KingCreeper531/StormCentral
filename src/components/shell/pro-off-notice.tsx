"use client";

import { PanelsTopLeft, X } from "lucide-react";
import { useSharedLayer } from "@/hooks/use-layer-link";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import { Button, IconButton } from "../ui/button";

/** A link to the Pro workspace opened the radar instead, because Professional mode is off: says so, and turns it on. */
export function ProOffNotice() {
  const t = useT();
  const asked = useAppStore((s) => s.proAsked);
  // A link to a radar layer has a notice of its own, in the same place (layer-link-notice.tsx).
  const layer = useSharedLayer((s) => !!s.layer);
  if (!asked || layer) return null;
  const turnOn = () => {
    const { setProfessional, setMode } = useAppStore.getState();
    setProfessional(true);
    setMode("professional");
  };
  return (
    <div
      role="status"
      data-chrome
      className="surface fixed right-4 left-[calc(var(--rail-w)_+_16px)] bottom-[calc(var(--tabbar-h)_+_12px)] z-50 flex items-center gap-3 py-2 pr-2 pl-3 md:right-6 md:bottom-6 md:left-auto md:w-[420px]"
    >
      <PanelsTopLeft className="size-4 shrink-0 text-ink-3" aria-hidden />
      <p className="min-w-0 flex-1 text-[0.8125rem] text-ink-2">{t("This link is for Professional mode, which is off. Here is the radar.")}</p>
      <Button variant="primary" size="sm" onClick={turnOn}>
        {t("Turn it on")}
      </Button>
      <IconButton label={t("Dismiss")} size="sm" onClick={() => useAppStore.setState({ proAsked: false })}>
        <X className="size-4" aria-hidden />
      </IconButton>
    </div>
  );
}
