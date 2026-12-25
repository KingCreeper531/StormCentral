import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GaugePage } from "@/components/gauge/gauge-page";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { GAUGE_POST_ON } from "@/lib/gauge-post/switch";

/** One gauge at one moment: nothing for a search engine. */
export const metadata: Metadata = { title: "River gauge", robots: { index: false } };

export default function Page() {
  if (!GAUGE_POST_ON) notFound();
  return (
    <SubpageShell width="max-w-6xl">
      <Suspense>
        <GaugePage />
      </Suspense>
    </SubpageShell>
  );
}
