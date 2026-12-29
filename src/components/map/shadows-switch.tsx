"use client";

import { useT } from "@/lib/i18n/use-t";
import { useMapStyleStore } from "@/store/map-style-store";
import { useVisit3d } from "@/store/visit-3d-store";
import { Toggle } from "../ui/toggle";

/** "Shadows" under "3D buildings" (lib/map/city-shadows): what they are, and while they're on what they wait for. */
export function ShadowsSwitch({ light, covered }: { /** The light map is on. */ light: boolean; covered: boolean }) {
  const t = useT();
  const { shadows, buildings3d, terrain3d } = useMapStyleStore((s) => s.style);
  const set = useMapStyleStore((s) => s.setStyle);
  /** The 3D button has them stand up without this setting. */
  const visit = useVisit3d((s) => s.on);
  const waiting = !buildings3d && !visit ? "They show once 3D buildings are on." : covered ? "The satellite map has shadows of its own." : !light ? "They show on the light map." : terrain3d ? "They show without 3D terrain." : null;
  return (
    <>
      <Toggle label={t("Shadows")} checked={shadows} onChange={(shadows) => set({ shadows })} waiting={waiting && t(waiting)} />
      <p className="label">{t("Of the 3D buildings on the light map, as the sun stands. Clouds aren't counted. None while rain or a warning is in view. On phones only fast ones show them, after the map was moved a little.")}</p>
    </>
  );
}
