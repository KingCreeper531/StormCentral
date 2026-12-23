"use client";

import type { Map as MlMap } from "maplibre-gl";
import { Map as MapIcon, Pause, Play, Plus, SkipBack, SkipForward } from "lucide-react";
import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/use-t";
import { nextScene, sceneTown, shortName } from "@/lib/broadcast/scenes";
import { cn } from "@/lib/utils";
import { useAirStore } from "@/store/air-store";
import { MAX_SCENES, useBroadcastStore, type BroadcastScene } from "@/store/broadcast-store";
import { useScenePictures } from "@/store/scene-pictures-store";
import { basemapPlaces } from "../map/basemap-places";
import { Control, KeyCap } from "./control-bits";
import { useDeskUi } from "./desk-ui";
import { useStudioMaybe, viewOf, type Studio } from "./studio";
import { pictureOf, stepScene, toggleTour } from "./use-scenes";

/** A scene as it last looked. */
export function ScenePicture({ scene, className }: { scene: BroadcastScene; className?: string }) {
  const url = useScenePictures((s) => s.pictures[scene.id]?.url);
  return (
    <span className={cn("grid aspect-video place-items-center overflow-hidden rounded-[4px] bg-surface-3 text-ink-3", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a small data: URL */}
      {url ? <img src={url} alt="" className="size-full object-cover" draggable={false} /> : <MapIcon className="size-5" aria-hidden />}
    </span>
  );
}

/** The name a new scene gets: the town in the middle of it. */
function nameFor(map: MlMap, t: ReturnType<typeof useT>, n: number): string {
  const c = map.getCenter();
  const b = map.getBounds();
  const town = sceneTown(basemapPlaces(map), { lat: c.lat, lon: c.lng }, b.getNorth() - b.getSouth());
  return town ?? t("Scene {n}", { n });
}

/** Saves the map as it is now as a scene, which is then the one on air. */
export function useSaveScene(): { save: () => void; full: boolean } {
  const t = useT();
  const studio = useStudioMaybe();
  const count = useBroadcastStore((s) => s.scenes.length);
  const say = useDeskUi((s) => s.say);
  const full = count >= MAX_SCENES;
  return { full, save: () => studio && say(saveScene(studio, t)) };
}

function saveScene(studio: Pick<Studio, "map" | "out">, t: ReturnType<typeof useT>): string | null {
  const { map } = studio;
  const view = viewOf(studio);
  if (!map || !view) return null;
  const { scenes, addScene } = useBroadcastStore.getState();
  const name = nameFor(map, t, scenes.length + 1);
  const id = addScene({ ...view, name });
  if (!id) return t("Twelve scenes are the most. Delete one first.");
  pictureOf(map, (url) => useScenePictures.getState().setPicture(id, url, useBroadcastStore.getState().scenes));
  // The map is there already.
  useAirStore.setState({ scene: id });
  return t("Saved as {name}", { name });
}

/** The saved scenes as pictures, the next one, and the tour. */
export function SceneControls() {
  const t = useT();
  const scenes = useBroadcastStore((s) => s.scenes);
  const scene = useAirStore((s) => s.scene);
  const tour = useAirStore((s) => s.tour);
  const goScene = useAirStore((s) => s.goScene);
  const { save, full } = useSaveScene();
  const next = scenes.find((s) => s.id === nextScene(scenes.map((x) => x.id), scene, 1));
  return (
    <section aria-label={t("Scenes")} className="flex items-start gap-3.5">
      <div className="w-[270px] shrink-0 space-y-[7px]">
        <Control icon={<SkipForward className="size-[18px] shrink-0" aria-hidden />} cap="PgDn" disabled={!next} onClick={() => stepScene(1)} className="w-full">
          <span className="block truncate">{next ? t("Next: {name}", { name: shortName(next.name) }) : t("Next scene")}</span>
        </Control>
        <div className="flex gap-[7px]">
          <Control icon={<SkipBack className="size-[18px] shrink-0" aria-hidden />} cap="PgUp" disabled={!next} onClick={() => stepScene(-1)} className="shrink-0 gap-1.5 px-2">
            {t("Back")}
          </Control>
          <Control icon={tour ? <Pause className="size-[18px] shrink-0" aria-hidden /> : <Play className="size-[18px] shrink-0" aria-hidden />} cap="T" on={tour} disabled={!next} onClick={toggleTour} className="flex-1 gap-1.5 px-2">
            {t("Tour")}
          </Control>
        </div>
      </div>
      <ul className="-my-1 flex min-w-0 flex-1 gap-3 overflow-x-auto overscroll-x-contain px-1 py-1">
        {scenes.map((s, i) => (
          <SceneButton key={s.id} scene={s} n={i + 1} on={s.id === scene} onClick={() => goScene(s.id)} className="w-[112px]" />
        ))}
        {!full && (
          <li className="w-[112px] shrink-0">
            <button type="button" onClick={save} aria-keyshortcuts="s" className="group block w-full text-left">
              <span className="grid aspect-video place-items-center rounded-[4px] border-[1.5px] border-dashed border-ink-3 bg-surface-1 text-ink-2 group-hover:bg-surface-2">
                <Plus className="size-6" aria-hidden />
              </span>
              <span className="mt-1.5 flex items-center gap-1.5 text-[13px] leading-[19px] font-semibold text-ink">
                <KeyCap>S</KeyCap>
                <span className="truncate">{t("Save view")}</span>
              </span>
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

export function SceneButton({ scene, n, on, onClick, className }: { scene: BroadcastScene; n?: number; on: boolean; onClick: () => void; className?: string }) {
  const ref = useRef<HTMLLIElement>(null);
  // A tour or a key can pick one that's out of sight.
  useEffect(() => {
    const row = ref.current?.parentElement;
    if (!on || !ref.current || !row) return;
    const [me, all] = [ref.current.getBoundingClientRect(), row.getBoundingClientRect()];
    if (me.left < all.left) row.scrollLeft -= all.left - me.left + 12;
    else if (me.right > all.right) row.scrollLeft += me.right - all.right + 12;
  }, [on]);
  return (
    <li ref={ref} className={cn("shrink-0", className)}>
      <button type="button" aria-pressed={on} aria-keyshortcuts={n && n <= 9 ? String(n) : undefined} onClick={onClick} title={scene.name} className="group block w-full text-left">
        <ScenePicture scene={scene} className={cn("shadow-[0_0_0_1px_var(--color-line-strong)]", on ? "shadow-[0_0_0_3px_var(--color-accent)]" : "group-hover:shadow-[0_0_0_2px_var(--color-ink-3)]")} />
        <span className={cn("mt-1.5 flex items-center gap-1.5 text-[13px] leading-[19px] font-semibold text-ink", !n && "justify-center text-[12.5px]")}>
          {n && n <= 9 && <KeyCap>{String(n)}</KeyCap>}
          <span className="truncate">{shortName(scene.name)}</span>
        </span>
      </button>
    </li>
  );
}
