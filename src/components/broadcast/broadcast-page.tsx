"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { PollAs } from "@/hooks/poll-as";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useSettingsSync } from "@/hooks/use-settings-sync";
import { deskId, deskIn, pictureSize, pictureUrl } from "@/lib/broadcast/link";
import { proView } from "@/lib/broadcast/pro-view";
import { useT } from "@/lib/i18n/use-t";
import { airWorkspace } from "@/lib/pro/link";
import { cn } from "@/lib/utils";
import { useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore, type BroadcastFormat } from "@/store/broadcast-store";
import { AirPanels } from "./air-panels";
import { NEW_DESK_UI, useDeskUi } from "./desk-ui";
import { useGuardBack, useGuardClosing } from "./leave-guard";
import { BESIDE, OneWindow, useFlat } from "./one-window";
import { ownButtons } from "./own-buttons";
import { FULL_SCREEN } from "./picture-window";
import { AirMap, AirStudio, useStudioMaybe } from "./studio";
import { LinkedMap, LinkedScan, usePictureLink } from "./use-air-link";
import { useOnPage } from "./use-on-page";

const FRAME: Record<BroadcastFormat, React.CSSProperties | undefined> = {
  auto: undefined,
  wide: { width: "min(100cqw, 100cqh * 16 / 9)", height: "min(100cqh, 100cqw * 9 / 16)" },
  tall: { width: "min(100cqw, 100cqh * 9 / 16)", height: "min(100cqh, 100cqw * 16 / 9)" },
};
/** Room for the bar with the buttons, so it never covers the Pro panels' own toolbar. */
const BAR_CLEARANCE = 64;
/** The controls that opened this window answer within this long; without them it can bring buttons of its own (own-buttons.ts). */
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
  const [panels] = useState(() => airWorkspace(desk));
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
  const [used, setUsed] = useState(false);
  const [ended, setEnded] = useState(false);
  const [newest, setNewest] = useState<number | null>(null);
  usePictureLink(desk, {
    ready: !ended,
    full,
    newest,
    onDesk: setThere,
    onEnd: () => {
      // Off air first: a window on air asks before it closes.
      useAirStore.getState().goOffAir();
      setEnded(true);
      window.close();
    },
  });
  useEffect(() => {
    if (!desk || there) return;
    const timer = setTimeout(() => {
      // Under a finger they wait for a tap too.
      useDeskUi.setState({ buttons: false });
      setAlone(true);
    }, NO_DESK_MS);
    return () => clearTimeout(timer);
  }, [desk, there]);
  if (there && alone) {
    setAlone(false);
    setUsed(false);
  }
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
    const { width, height } = pictureSize(format === "tall", { width: window.screen.availWidth, height: window.screen.availHeight });
    window.resizeTo(width + window.outerWidth - window.innerWidth, height + window.outerHeight - window.innerHeight);
  }, [format, linked]);

  // ── One window for both ──
  const [fresh] = useState(() => useAirStore.getState().since != null);
  const [covered, setCovered] = useState(0);
  const leave = useCallback(() => {
    useAirStore.getState().goOffAir();
    // Back where someone came from: the setup, or the radar.
    router.push(fresh ? "/broadcast/desk" : "/?mode=severe");
  }, [router, fresh]);
  useGuardClosing();
  // Opened for the picture, a window has no page to go back to. With controls in another window the question is theirs: here the page just stays.
  useGuardBack(fresh, () => alone && useDeskUi.getState().ask("end"), desk ? pictureUrl(desk) : "/broadcast");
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

  // On a phone held sideways the buttons stand beside the picture: over it they hid until when a warning lasts.
  const flat = useFlat();
  const touch = useMediaQuery("(pointer: coarse)");
  const shown = useDeskUi((s) => s.buttons);

  if (ended)
    return (
      <div className="grid h-full place-items-center bg-black p-6 text-center">
        <p className="text-lg font-semibold text-white">{t("The broadcast has ended. You can close this window.")}</p>
      </div>
    );

  const framed = format !== "auto";
  const buttons = ownButtons({ linked: !!desk, alone, fresh, used });
  /** What the buttons cover of the picture itself, which may stand in the middle of the window. */
  const below = (h: number) => (!buttons.there ? 0 : Math.max(0, covered - (framed ? (window.innerHeight - h) / 2 : 0)));
  const beside = buttons.there && flat && touch && shown;
  const picture = (inside: React.ReactNode) => (
    <div className={cn("absolute inset-y-0 left-0", framed && "grid place-items-center")} style={{ right: beside ? BESIDE : 0, containerType: framed ? "size" : undefined }}>
      <div className="relative isolate h-full w-full overflow-hidden bg-canvas" style={FRAME[format]}>
        {inside}
      </div>
    </div>
  );
  const controls = buttons.there && <OneWindow open={buttons.open} full={full} onFull={toggleFull} onEnd={leave} onOwnWindow={ownWindow} onBelow={setCovered} />;
  return (
    <PollAs.Provider value={pro ? "professional" : "severe"}>
      <div
        className={cn("absolute inset-0", framed && "bg-black")}
        onPointerDownCapture={() => alone && setUsed(true)}
        // A tap on the picture brings the buttons back. The map's canvas calls itself a region too.
        onClick={(e) => e.target instanceof Element && !e.target.closest("button, [role=region]:not(canvas), [role=toolbar], [role=dialog], [role=alertdialog]") && useDeskUi.setState({ buttons: true })}
        onDoubleClick={linked ? toggleFull : undefined}
      >
        <Idle on={linked} />
        {/* A picture of a shape of its own stands in the middle of the window, as large as fits. */}
        {pro ? (
          <>
            {picture(<AirPanels workspace={panels} clearance={buttons.room ? BAR_CLEARANCE : 0} below={below(window.innerHeight)} onNewest={setNewest} />)}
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
            {picture(<AirMap below={below(framed ? Math.min(window.innerHeight, format === "tall" ? (window.innerWidth * 16) / 9 : (window.innerWidth * 9) / 16) : window.innerHeight)} />)}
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
