"use client";

import { X } from "lucide-react";
import { useSharedLayer } from "@/hooks/use-layer-link";
import { useLayersOffered } from "@/hooks/use-pane-layer";
import { useT } from "@/lib/i18n/use-t";
import { nameIn } from "@/lib/pro/layers/text";
import { LINK_WORDS, notOffered } from "@/lib/pro/layers/words";
import { useAppStore } from "@/store/app-store";
import { useProCaps } from "../pro/use-pro-caps";
import { Button, IconButton } from "../ui/button";

/**
 * A link to somebody's radar layer (lib/pro/layers/share.ts) that can't just
 * open: something is wrong with it, Professional mode is off or another mode
 * is open, or this device doesn't have full-detail radar. Where it can, the
 * Professional workspace takes the layer and this has nothing to say.
 */
export default function LayerLinkNotice() {
  const t = useT();
  const layer = useSharedLayer((s) => s.layer);
  const close = useSharedLayer((s) => s.close);
  const { volume } = useProCaps();
  const offered = useLayersOffered(volume);
  const on = useAppStore((s) => s.professional);
  const mode = useAppStore((s) => s.mode);
  if (!layer || ("code" in layer && offered && on && mode === "professional")) return null;
  const name = "code" in layer ? nameIn(layer.code) : "";
  const text =
    "problem" in layer
      ? t(LINK_WORDS[layer.problem])
      : `${name ? t("This link has the radar layer {name}.", { name }) : t("This link has a radar layer.")} ${t(!offered ? notOffered(volume) : on ? "It opens in Professional mode." : "Layers are part of Professional mode, which is off.")}`;
  const open = () => {
    const app = useAppStore.getState();
    app.setProfessional(true);
    app.setMode("professional");
  };
  return (
    <div role="status" className="surface fixed right-4 left-[calc(var(--rail-w)_+_16px)] bottom-[calc(var(--tabbar-h)_+_12px)] z-50 space-y-2.5 p-3 md:right-6 md:bottom-6 md:left-auto md:w-[380px]">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 pt-1 text-[0.8125rem] leading-snug break-words text-ink">{text}</p>
        <IconButton size="sm" label={t("Close")} onClick={close}>
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
      {"code" in layer && offered && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="primary" onClick={open}>
            {t(on ? "Open it" : "Turn it on and look")}
          </Button>
          <Button size="sm" variant="ghost" onClick={close}>
            {t("Not now")}
          </Button>
        </div>
      )}
    </div>
  );
}
