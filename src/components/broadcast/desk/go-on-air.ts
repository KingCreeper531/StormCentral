"use client";

import { useRouter } from "next/navigation";
import { useAirStore } from "@/store/air-store";
import { useDeskUi } from "../desk-ui";
import { canOpenPicture, openPictureWindow } from "../picture-window";
import { useReady } from "../ready";

/** Goes on air: the picture in a window of its own, or in this one with the controls over it where no second one can open. */
export function useGoOnAir() {
  const router = useRouter();
  const ready = useReady();
  const { ask, setTab } = useDeskUi.getState();
  const here = () => {
    useAirStore.getState().goOnAir();
    router.push("/broadcast");
  };
  /** Asks first when something isn't there yet. */
  const go = () => {
    if (ready.some((r) => r.state !== "ok")) ask("unready");
    else now();
  };
  const now = () => {
    if (!canOpenPicture()) return here();
    if (!openPictureWindow()) return ask("blocked");
    useAirStore.getState().goOnAir();
    setTab("run");
  };
  return { ready, go, now, here };
}
