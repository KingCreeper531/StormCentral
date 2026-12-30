"use client";

import { PanelsTopLeft, X } from "lucide-react";
import { useCallback, useState } from "react";
import { useSharedLayer } from "@/hooks/use-layer-link";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import { Button, IconButton } from "../ui/button";
import { Offer } from "./offer";

/**
 * A link to the Pro workspace opened the radar instead, because Professional mode is off: says so, and turns it on. It goes
 * with the next mode, but not before somebody can have read it: in very large letters Radar may have no room for it.
 */
export function ProOffNotice() {
  const t = useT();
  const asked = useAppStore((s) => s.proAsked);
  const on = useAppStore((s) => s.professional);
  const mode = useAppStore((s) => s.mode);
  // A link to a radar layer has a notice of its own, in the same place (layer-link-notice.tsx).
  const layer = useSharedLayer((s) => !!s.layer);
  const [owed, setOwed] = useState({ is: asked, mode, seen: false });
  if (asked && !owed.is) setOwed({ is: true, mode, seen: false });
  else if (owed.is && mode !== owed.mode) setOwed({ ...owed, is: !owed.seen, mode });
  const seen = useCallback(() => setOwed((o) => (o.seen ? o : { ...o, seen: true })), []);
  if (!owed.is || on || layer) return null;
  const dismiss = () => {
    useAppStore.setState({ proAsked: false });
    setOwed({ ...owed, is: false });
  };
  const turnOn = () => {
    const { setProfessional, setMode } = useAppStore.getState();
    setProfessional(true);
    setMode("professional");
  };
  return (
    <Offer now onSeen={seen} data-chrome className="md:w-[420px]">
      <PanelsTopLeft className="size-4 shrink-0 text-ink-3" aria-hidden />
      <p className="min-w-0 flex-1 text-[0.8125rem] text-ink-2">{t("This link is for Professional mode, which is off. Here is the radar.")}</p>
      <Button variant="primary" size="sm" onClick={turnOn}>
        {t("Turn it on")}
      </Button>
      <IconButton label={t("Dismiss")} size="sm" onClick={dismiss}>
        <X className="size-4" aria-hidden />
      </IconButton>
    </Offer>
  );
}
