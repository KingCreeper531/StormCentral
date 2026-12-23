"use client";

import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { INPUT } from "./fields";

export interface PaneChoice {
  id: string;
  /** Its number, as in "P2". */
  n: number;
  /** What it shows now. */
  label: string;
}

/** Which panel of the map a layer goes on. With one panel there's nothing to ask. */
export function PanelPicker({ panes, value, onChange }: { panes: PaneChoice[]; value: string; onChange: (pane: string) => void }) {
  const t = useT();
  if (panes.length < 2) return null;
  return (
    <label className="flex items-center gap-2 text-[12px] text-ink-2">
      <span className="shrink-0">{t("In panel")}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={cn(INPUT, "flex-1")}>
        {panes.map((p) => (
          <option key={p.id} value={p.id}>
            {p.n}: {p.label}
          </option>
        ))}
      </select>
    </label>
  );
}
