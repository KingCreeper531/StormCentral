"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { prefetchMode } from "@/hooks/queries";
import { preloadPart } from "@/hooks/use-part";
import { viewQuery } from "@/hooks/use-url-sync";
import type { ModeId } from "@/modes/registry";
import { useAppStore } from "@/store/app-store";
import { MODE_CODE } from "./mode-parts";

/**
 * Mode navigation shared by the rail and the phone tab bar.
 * From sub-pages (community, profiles, auth) a mode pick also navigates home.
 */
export function useModeNav() {
  const storeMode = useAppStore((s) => s.mode);
  const setStoreMode = useAppStore((s) => s.setMode);
  const qc = useQueryClient();
  const pathname = usePathname();
  const router = useRouter();
  const onHome = pathname === "/";
  const professional = useAppStore((s) => s.professional);

  const select = (m: ModeId) => {
    setStoreMode(m);
    // With the mode and place in the address, so a copied link opens the same view.
    if (!onHome) router.push(`/?${viewQuery(useAppStore.getState())}`);
  };
  /** Prefetch a mode's code and feeds so the switch lands on data, not skeletons. */
  const warm = (m: ModeId) => {
    void preloadPart(MODE_CODE[m]);
    prefetchMode(qc, m, useAppStore.getState().location);
  };

  /** The mode marked as current — none on sub-pages; the radar where Professional mode was left on screen but is off now (app-shell). */
  const active: ModeId | null = !onHome ? null : storeMode === "professional" && !professional ? "severe" : storeMode;
  return { active, select, warm };
}
