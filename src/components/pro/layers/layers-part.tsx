"use client";

import type { ComponentProps } from "react";
import { usePart } from "@/hooks/use-part";
import { useT } from "@/lib/i18n/use-t";
import { PartFailed } from "../../ui/part-failed";
import type { LayersPanel } from "./layers-panel";

const load = () => import("./layers-panel").then((m) => m.LayersPanel);

/** The side panel for radar layers. Its code, with the editor, the sliders and sharing, loads when it's first opened: most people only look at radar. */
export function LayersPart(props: ComponentProps<typeof LayersPanel>) {
  const t = useT();
  const { Part, failed, gone, retry } = usePart(load);
  if (Part) return <Part {...props} />;
  if (failed) return <PartFailed text={t("{page} couldn't be loaded. Check your connection.", { page: t("My radar layers") })} gone={gone} onRetry={retry} className="min-h-40" />;
  return (
    <p role="status" className="p-3 text-[12px] text-ink-2">
      {t("Loading")}
    </p>
  );
}
