"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PollAs } from "@/hooks/poll-as";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useSettingsSync } from "@/hooks/use-settings-sync";
import { deskId } from "@/lib/broadcast/link";
import { proView } from "@/lib/broadcast/pro-view";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useDrawStore } from "@/store/draw-store";
import { useLoop } from "../../radar/loop-context";
import { CommandPalette } from "../../shell/command-palette";
import { AirExport } from "../air-export";
import { AirPanels } from "../air-panels";
import { keysToPage, NEW_DESK_UI, useDeskUi } from "../desk-ui";
import { useGuardBack, useGuardClosing } from "../leave-guard";
import { PanelPage } from "../panel-pages";
import { canOpenPicture, endPicture, fullScreenPicture, isThere, usePicture } from "../picture-window";
import { Ask, AskEnd } from "../questions";
import { SamplePicture } from "../sample-picture";
import { useSaveScene } from "../scene-controls";
import { SickRadarOnAir } from "../sick-on-air";
import { AirMap, AirStudio, useDarkMap, useStudio, useStudioMaybe } from "../studio";
import { LinkedMap, useDeskLink } from "../use-air-link";
import { useAirKeys } from "../use-air-keys";
import { useMissingPictures } from "../use-scenes";
import { useOnPage } from "../use-on-page";
import { useStepScan } from "../use-step-scan";
import { DeskBar, DeskWarnings } from "./desk-bar";
import { useGoOnAir } from "./go-on-air";
import { RunFoot, RunHead, RunSide } from "./run";
import { Caption, GoOnAirButton, openPart, SetupFoot, SetupHead, SetupSide, type Shown } from "./setup";

/**
 * The controls of Broadcast mode on a page of their own (/broadcast/desk),
 * which viewers don't see: setting the picture up, and running it while it's
 * on air in its own window (/broadcast?desk=…, broadcast-page.tsx). The two
 * are linked by use-air-link.ts. On a phone or in the installed apps, where
 * no second window can open, this page only sets up and going on air moves to
 * the picture itself, with buttons over it.
 */
export function DeskPage() {
  useSettingsSync();
  const t = useT();
  const hydrated = useAppStore((s) => s.hydrated);
  useOnPage("desk");
  return (
    <main className="fixed inset-0 flex flex-col bg-canvas text-ink">
      {hydrated ? (
        <Loaded />
      ) : (
        <div className="grid h-full place-items-center">
          <p className="label">{t("Loading map")}</p>
        </div>
      )}
    </main>
  );
}

function Loaded() {
  const [desk] = useState(deskId);
  useDeskLink(desk, true);
  const professional = useAppStore((s) => s.professional);
  const saved = useBroadcastStore((s) => s.proView);
  const pro = proView(professional, saved).on;
  const [shown, setShown] = useState<Shown>("storm");
  const setup = useDeskUi((s) => s.tab) === "setup";
  /** A sample lies over the map. */
  const covered = setup && shown !== "now";
  // A picture that's on air already, found again after a reload, is there to be run.
  const live = useAirStore((s) => s.since != null);
  useEffect(() => {
    if (live && canOpenPicture()) useDeskUi.getState().setTab("run");
  }, [live]);
  // The next visit starts at the first page again.
  useEffect(() => () => useDeskUi.setState(NEW_DESK_UI), []);
  const props = { covered, shown, onShow: setShown };
  return (
    <PollAs.Provider value={pro ? "professional" : "severe"}>
      {pro ? (
        <Desk {...props} />
      ) : (
        <AirStudio asleep={covered}>
          <LinkedMap />
          <Desk {...props} />
        </AirStudio>
      )}
    </PollAs.Provider>
  );
}

function Desk({ covered, shown, onShow }: { covered: boolean; shown: Shown; onShow: (s: Shown) => void }) {
  const t = useT();
  const router = useRouter();
  const studio = useStudioMaybe();
  const { tab, panel, ask, note, say } = useDeskUi();
  const since = useAirStore((s) => s.since);
  const format = useBroadcastStore((s) => s.format);
  const { state, news } = usePicture();
  const there = isThere(state);
  const satellite = useAppStore((s) => s.radar.satelliteMap);
  const dark = useDarkMap(satellite);
  const [exporting, setExporting] = useState(false);
  const wide = useMediaQuery("(min-width: 1024px)");
  const setup = tab === "setup" || !canOpenPicture();
  const leave = () => (since == null ? router.push("/?mode=severe") : ask("leave"));
  // Back and closing this tab leave a picture on air without its controls. Where both share one window, that one asks (broadcast-page.tsx).
  const [wasLive, setWasLive] = useState(false);
  if (since != null && !wasLive && canOpenPicture()) setWasLive(true);
  useGuardBack(wasLive, () => ask("leave"), "/broadcast/desk");
  useGuardClosing();

  // The preview has the shape of the picture's window, or of the one that would open.
  const shape = there && news?.width && news.height && format === "auto" ? Math.min(2.6, Math.max(0.42, news.width / news.height)) : format === "tall" ? 9 / 16 : 16 / 9;
  const tallShare = shape / (16 / 9);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => say(null), 4000);
    return () => clearTimeout(timer);
  }, [note, say]);

  /** Held upright, a phone's own picture is the vertical one: it comes first. */
  const upright = useMediaQuery("(orientation: portrait)") && !canOpenPicture();
  const vertical = (
    <div className="mx-auto max-w-[280px]">
      <Caption title={t("Vertical")} note={t("1080 x 1920")} />
      <SamplePicture kind="storm" tall dark={dark} onPart={openPart} label={t("How the vertical picture looks")} />
    </div>
  );

  return (
    <>
      <DeskBar onLeave={leave} />
      <DeskWarnings />
      <div className="relative min-h-0 flex-1 lg:[container-type:size]">
        <div
          onClick={keysToPage}
          className={cn(
            "h-full overflow-y-auto overscroll-contain px-6 pt-3.5 max-lg:pr-[max(14px,env(safe-area-inset-right))] max-lg:pl-[max(14px,env(safe-area-inset-left))] lg:grid lg:grid-cols-[var(--pw)_minmax(0,1fr)] lg:gap-6 lg:overflow-hidden",
            // As wide as leaves the rest of the left column in sight, also under a warning strip.
            "[--pw:min(max(540px,(100cqh-246px)*16/9),100vw-72px-412px)]",
          )}
        >
          <div className="min-w-0 space-y-2.5 pb-4 lg:-mx-1 lg:overflow-y-auto lg:px-1">
            {setup ? <SetupHead shown={shown} onShow={onShow} /> : <RunHead />}
            {setup && upright && shown !== "now" && vertical}
            <div className="flex items-start gap-3.5">
              <div className={cn("min-w-0", setup && wide ? "w-[calc((100%-14px)/1.3164)]" : "w-full")}>
                {setup && <Caption title={shown === "now" && format === "tall" ? t("Vertical, right now") : t("Wide")} note={shown === "now" ? undefined : t("1920 x 1080, for YouTube, Twitch and TV")} />}
                <div className="relative grid aspect-video place-items-center overflow-hidden rounded-[var(--radius-control)] bg-surface-3">
                  <div className="relative overflow-hidden bg-canvas" style={tallShare >= 1 ? { width: "100%", height: `${100 / tallShare}%` } : { height: "100%", width: `${100 * tallShare}%` }}>
                    {studio ? <AirMap preview tours={!there} /> : <AirPanels preview elsewhere={there || covered ? { newest: news?.newest ?? null } : undefined} />}
                  </div>
                  {covered && shown !== "now" && <SamplePicture kind={shown} dark={dark} onPart={openPart} label={t("How the picture looks")} className="absolute inset-0 z-[26]" />}
                </div>
              </div>
              {setup && wide && (
                <div className="min-w-0 flex-1">
                  <Caption title={t("Vertical")} note={t("1080 x 1920")} />
                  <SamplePicture kind="storm" tall dark={dark} onPart={openPart} label={t("How the vertical picture looks")} />
                </div>
              )}
            </div>
            <SickRadarOnAir />
            {setup && satellite && <p className="note">{t("Satellite pictures only show under Right now. The samples have a dark map.")}</p>}
            {setup ? <SetupFoot dark={dark} wide={wide} /> : <RunFoot />}
            {setup && !wide && !upright && vertical}
          </div>
          <div className={cn("flex min-h-0 min-w-0 flex-col max-lg:pb-24 lg:pb-4", panel && !wide && "fixed inset-0 z-50 bg-canvas pt-[max(14px,env(safe-area-inset-top))] pr-[max(14px,env(safe-area-inset-right))] pb-[max(14px,env(safe-area-inset-bottom))] pl-[max(14px,env(safe-area-inset-left))]")}>
            {panel && panel !== "more" ? (
              <PanelPage panel={panel} className="min-h-0 flex-1" />
            ) : (
              <div className="min-h-0 flex-1 lg:-mr-3 lg:overflow-y-auto lg:overscroll-contain lg:pr-3">{setup ? <SetupSide /> : <RunSide onExport={() => setExporting(true)} />}</div>
            )}
            {setup && !(panel && !wide) && (
              <div className="shrink-0 pt-2.5 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:border-t max-lg:border-line-strong max-lg:bg-canvas max-lg:pr-[max(14px,env(safe-area-inset-right))] max-lg:pl-[max(14px,env(safe-area-inset-left))] max-lg:pb-[max(12px,env(safe-area-inset-bottom))]">
                <GoOnAirButton />
              </div>
            )}
          </div>
        </div>
      </div>
      <p role="status" className={cn("pointer-events-none fixed bottom-4 left-1/2 z-[60] -translate-x-1/2 rounded-[var(--radius-control)] bg-ink px-4 py-2 text-[14.5px] font-semibold text-canvas transition-opacity", note ? "opacity-100" : "opacity-0")}>
        {note}
      </p>
      {studio && <ScenePictures on={covered && since == null && !there} />}
      {studio ? <MapKeys on={!setup} exporting={exporting} onExport={() => setExporting(true)} /> : <PanelKeys on={!setup} />}
      {studio && <AirExport open={exporting} onClose={() => setExporting(false)} />}
      <CommandPalette />
      <Questions />
    </>
  );
}

/** While a sample lies over the map, it can go and take the pictures the scenes still lack. */
function ScenePictures({ on }: { on: boolean }) {
  const { map, out } = useStudio();
  const { loop } = useLoop();
  useMissingPictures({ map, out, on: on && loop.frames.length > 0 });
  return null;
}

/** The letter keys belong to running: while setting up, someone is mostly typing. */
function MapKeys({ on, exporting, onExport }: { on: boolean; exporting: boolean; onExport: () => void }) {
  const { save } = useSaveScene();
  const stepScan = useStepScan();
  const palette = useAppStore((s) => s.paletteOpen);
  useAirKeys({ on: on && !exporting && !palette, map: true, fullScreen: fullScreenKey, saveScene: save, exportVideo: onExport, stepScan });
  return null;
}
function PanelKeys({ on }: { on: boolean }) {
  const palette = useAppStore((s) => s.paletteOpen);
  useAirKeys({ on: on && !palette, map: false, fullScreen: fullScreenKey });
  return null;
}
const fullScreenKey = () => useAirStore.getState().since != null && fullScreenPicture();

function Questions() {
  const t = useT();
  const router = useRouter();
  const question = useDeskUi((s) => s.question);
  const { ready, now, here } = useGoOnAir();
  const end = () => {
    endPicture();
    useAirStore.getState().goOffAir();
    useDrawStore.getState().setOpen(false);
    useDeskUi.getState().setTab("setup");
  };
  const radar = () => router.push("/?mode=severe");
  if (question === "end") return <AskEnd ownWindow onEnd={end} />;
  if (question === "leave")
    return (
      <Ask
        title={t("You're on air")}
        answers={[
          { label: t("Stay here"), look: "main" },
          { label: t("Leave, the picture stays on air"), onClick: radar },
          { label: t("End the broadcast and leave"), look: "end", onClick: () => (end(), radar()) },
        ]}
      >
        <p>{t("The picture can go on in its own window without these controls. Open Broadcast mode in this tab again to get them back.")}</p>
      </Ask>
    );
  if (question === "blocked")
    return (
      <Ask title={t("The browser blocked the picture's window")} answers={[{ label: t("Try again"), look: "main", onClick: now }, { label: t("Go on air in this window"), onClick: here }, { label: t("Cancel") }]}>
        <p>{t("Allow pop-ups for this page in the address bar, then try again. In this window, viewers see the buttons too until you hide them.")}</p>
      </Ask>
    );
  if (question === "unready")
    return (
      <Ask title={t("Not everything is ready")} answers={[{ label: t("Wait"), look: "main" }, { label: t("Go on air anyway"), onClick: now }]}>
        <ul className="space-y-1">
          {ready.filter((r) => r.state !== "ok").map((r) => (
            <li key={r.id} className="font-semibold text-ink">
              {r.id === "place" ? t("No place picked yet: it would be {place}.", { place: r.value }) : r.label}
            </li>
          ))}
        </ul>
        <p className="mt-1.5">{t("The picture says itself what's still loading or missing.")}</p>
      </Ask>
    );
  return null;
}

