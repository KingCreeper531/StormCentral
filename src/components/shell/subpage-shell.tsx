"use client";

import { useForecast } from "@/hooks/queries";
import { useSettingsSync } from "@/hooks/use-settings-sync";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { WeatherBackground } from "../background/weather-background";
import { Composer } from "../community/composer";
import { GUTTER, PAGE_PAD } from "./chrome";
import { CommandPalette } from "./command-palette";
import { Rail } from "./rail";
import { preloadRedBar, RedWarning } from "./red-warning";
import { TabBar } from "./tab-bar";
import { TopBar } from "./top-bar";

// Asked for before the page is drawn, but not in its first load: most days nobody has a red warning.
if (typeof window !== "undefined") preloadRedBar();

/** Chrome for secondary pages: same sky, rail, top bar and tab bar, with a narrower content column. `edges`: the page goes to the frame itself, without margins. */
export function SubpageShell({ children, width = "max-w-2xl", edges = false }: { children: React.ReactNode; width?: string; edges?: boolean }) {
  // Here too: /settings is where most synced settings change.
  useSettingsSync();
  const loc = useAppStore((s) => s.location);
  const f = useForecast().data;
  return (
    <>
      <WeatherBackground
        lat={loc.lat}
        lon={loc.lon}
        code={f?.current.code ?? null}
        cloudPct={f?.current.cloud ?? null}
        windMs={f?.current.windSpeed ?? null}
        windDirDeg={f?.current.windDir ?? null}
        precipMm={f?.current.precip ?? null}
      />
      <Rail />
      <TopBar />
      {/* The way past the menu (app/layout) stops before a red warning, not after it. */}
      <div id="main" tabIndex={-1}>
        <RedWarning />
      </div>
      <CommandPalette />
      {COMMUNITY_ENABLED && <Composer />}
      <main data-makes-room className={edges ? "relative w-full pt-[var(--topbar-h)] pb-[var(--tabbar-h)]" : cn("relative mx-auto w-full", GUTTER, PAGE_PAD, width)}>{children}</main>
      <TabBar />
    </>
  );
}
