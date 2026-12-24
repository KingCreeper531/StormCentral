import type { Metadata } from "next";
import { OwnMapScores } from "@/components/radar/own-map-scores";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { PageHead } from "@/components/ui/section";
import { T } from "@/components/ui/t";

export const metadata: Metadata = { title: "Our radar map in numbers", robots: { index: false } };

/** How our own radar map does while nobody sees it yet (lib/radar/joined, OWN_MAP_HIDDEN). Not linked from anywhere. */
export default function RadarScoresPage() {
  return (
    <SubpageShell width="max-w-3xl">
      <PageHead title={<T>Our radar map in numbers</T>}>
        <T>Once an hour our own radar map and NOAA&apos;s two maps are compared with what airport stations reported at that minute. No map uses these reports.</T>
      </PageHead>
      <OwnMapScores />
    </SubpageShell>
  );
}
