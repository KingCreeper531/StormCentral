"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { PollAs } from "@/hooks/poll-as";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { useSettingsSync } from "@/hooks/use-settings-sync";
import { deskId, deskIn, pictureUrl } from "@/lib/broadcast/link";
import { proView } from "@/lib/broadcast/pro-view";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore, type BroadcastFormat } from "@/store/broadcast-store";
import { AirPanels } from "./air-panels";
import { NEW_DESK_UI, useDeskUi } from "./desk-ui";
import { OneWindow } from "./one-window";
import { FULL_SCREEN } from "./picture-window";
import { AirMap, AirStudio, useStudioMaybe } from "./studio";
import { LinkedMap, LinkedScan, usePictureLink } from "./use-air-link";
import { useOnPage } from "./use-on-page";

const FRAME: Record<BroadcastFormat, React.CSSProperties | undefined> = {
  auto: undefined,
  wide: { width: "min(100vw, 100dvh * 16 / 9)", height: "min(100dvh, 100vw * 9 / 16)" },
  tall: { width: "min(100vw, 100dvh * 9 / 16)", height: "min(100dvh, 100vw * 16 / 9)" },
};
/** Room for the bar with the buttons, so it never covers the Pro panels' own toolbar. */
const BAR_CLEARANCE = 64;
/** The controls that opened this window answer within this long; without them it gets buttons of its own. */
const NO_DESK_MS = 8000;

/**
 * Broadcast mode's picture (/broadcast): the radar map full screen under the
 * on-air graphics, for streaming or recording, or Professional mode's panels
 * under the same graphics (the Pro view, while Professional mode is on).
 *
 * With ?desk=… it belongs to the controls in another window
 * (desk/desk-page.tsx) and has none itself. Without, as streaming programs
 * and phones open it, its buttons come over it when they're asked for
 * (one-window.tsx). It's kept off the app's radar, so nobody opening the
 * radar lands in it.
 */
export function BroadcastPage() {
  const hydrated = useAppStore((s) => s.hydrated);
  const t = useT();
  return (
    <main className="fixed inset-0 bg-canvas">
      {hydrated ? (
        <Picture />
      ) : (
        <div className="grid h-full place-items-center">
          <p className="label">{t("Loading map")}</p>
        </div>
      )}
    </main>
  );
}

const fill = () => void document.documentElement.requestFullscreen?.().catch(() => {});

function Picture() {
  const t = useT();
  const router = useRouter();
  const professional = useAppStore((s) => s.professional);
  const saved = useBroadcastStore((s) => s.proView);
  const format = useBroadcastStore((s) => s.format);
  const pro = proView(professional, saved).on;
  useOnPage(pro ? "pro" : "on");
  const [desk, setDesk] = useState(() => deskIn(window.location.search));
  // Settings come from the controls while they're there: two windows of one browser needn't both ask the account.
  useSettingsSync(!desk);

  const [full, setFull] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const sync = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else fill();
  }, []);

  // ── The controls in the other window ──
  const [there, setThere] = useState(false);
  const [alone, setAlone] = useState(!desk);
  const [ended, setEnded] = useState(false);
  const [newest, setNewest] = useState<number | null>(null);
  usePictureLink(desk, {
    ready: !ended,
    full,
    newest,
    onDesk: setThere,
    onEnd: () => {
      setEnded(true);
      window.close();
    },
  });
  useEffect(() => {
    if (!desk || there) return;
    const timer = setTimeout(() => setAlone(true), NO_DESK_MS);
    return () => clearTimeout(timer);
  }, [desk, there]);
  if (there && alone) setAlone(false);
  const linked = !!desk && !alone;
  useEffect(() => {
    document.title = desk ? t("Broadcast picture") : t("Broadcast mode");
  }, [desk, t]);
  // "Full screen" in the other window: its click is passed on with the message (picture-window.ts).
  useEffect(() => {
    if (!desk) return;
    const heard = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.data === FULL_SCREEN) toggleFull();
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, [desk, toggleFull]);
  useHotkeys({ f: toggleFull }, linked);
  // Wide or vertical picked at the controls: the window takes the shape, where the browser lets it.
  const shape = useRef(format);
  useEffect(() => {
    if (shape.current === format) return;
    shape.current = format;
    if (!linked || format === "auto" || document.fullscreenElement) return;
    const { availWidth: aw, availHeight: ah } = window.screen;
    const [w, h] = format === "tall" ? [1080, 1920] : [1920, 1080];
    const k = Math.min(1, (aw * 0.9) / w, (ah * 0.86) / h);
    window.resizeTo(Math.round(w * k) + window.outerWidth - window.innerWidth, Math.round(h * k) + window.outerHeight - window.innerHeight);
  }, [format, linked]);

  // ── One window for both ──
  const [fresh] = useState(() => useAirStore.getState().since != null);
  const [covered, setCovered] = useState(0);
  const leave = useCallback(() => {
    useAirStore.getState().goOffAir();
    // Back where someone came from: the setup, or the radar.
    router.push(fresh ? "/broadcast/desk" : "/?mode=severe");
  }, [router, fresh]);
  useLeaveGuard(!desk && fresh, () => useDeskUi.getState().ask("end"));
  useEffect(() => () => useDeskUi.setState(NEW_DESK_UI), []);
  const ownWindow = () => {
    const id = desk ?? deskId();
    // The new page finds this picture on air and takes over its state.
    useAirStore.getState().goOnAir();
    if (!window.open(`/broadcast/desk?desk=${encodeURIComponent(id)}`, "_blank")) return;
    if (!desk) window.history.replaceState(window.history.state, "", pictureUrl(id));
    setDesk(id);
    useDeskUi.setState({ panel: null });
  };

  if (ended)
    return (
      <div className="grid h-full place-items-center bg-black p-6 text-center">
        <p className="text-lg font-semibold text-white">{t("The broadcast has ended. You can close this window.")}</p>
      </div>
    );

  const framed = format !== "auto";
  /** What the buttons cover of the picture itself, which may stand in the middle of the window. */
  const below = (h: number) => Math.max(0, covered - (framed ? (window.innerHeight - h) / 2 : 0));
  const controls = alone && <OneWindow open={fresh} full={full} onFull={toggleFull} onEnd={leave} onOwnWindow={ownWindow} onBelow={setCovered} />;
  return (
    <PollAs.Provider value={pro ? "professional" : "severe"}>
      <div
        className={cn("absolute inset-0", framed && "grid place-items-center bg-black")}
        // A tap on the picture brings the buttons back.
        onClick={(e) => e.target instanceof Element && !e.target.closest("button, [role=region], [role=toolbar], [role=dialog], [role=alertdialog]") && useDeskUi.setState({ buttons: true })}
        onDoubleClick={linked ? toggleFull : undefined}
      >
        <Idle on={linked} />
        {/* A picture of a shape of its own stands in the middle of the window, as large as fits. */}
        {pro ? (
          <>
            <div className="relative isolate h-full w-full overflow-hidden bg-canvas" style={FRAME[format]}>
              <AirPanels clearance={linked ? 0 : BAR_CLEARANCE} below={below(window.innerHeight)} onNewest={setNewest} />
            </div>
            {controls}
          </>
        ) : (
          <AirStudio>
            {desk && (
              <>
                <LinkedMap />
                <LinkedScan />
                <CalmDoubleClick on={linked} />
              </>
            )}
            <div className="relative isolate h-full w-full overflow-hidden bg-canvas" style={FRAME[format]}>
              <AirMap below={below(framed ? Math.min(window.innerHeight, format === "tall" ? (window.innerWidth * 16) / 9 : (window.innerWidth * 9) / 16) : window.innerHeight)} />
            </div>
            {controls}
          </AirStudio>
        )}
      </div>
    </PollAs.Provider>
  );
}

/** A double click fills the screen here, so it doesn't also zoom the map. */
function CalmDoubleClick({ on }: { on: boolean }) {
  const map = useStudioMaybe()?.map;
  useEffect(() => {
    if (!map || !on) return;
    map.doubleClickZoom.disable();
    return () => map.doubleClickZoom.enable();
  }, [map, on]);
  return null;
}

/** The pointer isn't part of the picture: it goes when it rests. */
function Idle({ on }: { on: boolean }) {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const moved = () => {
      delete root.dataset.idle;
      clearTimeout(timer);
      timer = setTimeout(() => (root.dataset.idle = ""), 2500);
    };
    moved();
    window.addEventListener("pointermove", moved);
    return () => {
      window.removeEventListener("pointermove", moved);
      clearTimeout(timer);
      delete root.dataset.idle;
    };
  }, [on]);
  return null;
}

/** On air in this window: the browser's Back button and closing the tab ask first. */
function useLeaveGuard(on: boolean, onBack: () => void) {
  const asked = useRef(onBack);
  useEffect(() => {
    asked.current = onBack;
  });
  useEffect(() => {
    if (!on) return;
    const { href } = window.location;
    // One step more to go back to: the page stays, and the question comes.
    const stay = () => window.history.pushState(window.history.state, "", href);
    stay();
    const back = () => {
      if (useAirStore.getState().since == null) return;
      stay();
      asked.current();
    };
    const closing = (e: BeforeUnloadEvent) => {
      if (useAirStore.getState().since != null) e.preventDefault();
    };
    window.addEventListener("popstate", back);
    window.addEventListener("beforeunload", closing);
    return () => {
      window.removeEventListener("popstate", back);
      window.removeEventListener("beforeunload", closing);
    };
  }, [on]);
}
