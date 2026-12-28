import type { Metadata } from "next";
import { Suspense } from "react";
import { PastTornadoPage } from "@/components/history/past-tornado";
import { SubpageShell } from "@/components/shell/subpage-shell";

/** Not for search engines: what's on it depends on the address, and nobody should come upon one without having asked. */
export const metadata: Metadata = { title: "A past tornado", robots: { index: false } };

export default function PastTornado() {
  return (
    <SubpageShell width="max-w-3xl">
      <Suspense>
        <PastTornadoPage />
      </Suspense>
    </SubpageShell>
  );
}
