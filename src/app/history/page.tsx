import type { Metadata } from "next";
import { Suspense } from "react";
import { StormHistoryReport } from "@/components/history/storm-history";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { T } from "@/components/ui/t";

export const metadata: Metadata = {
  title: "Storm history: hail and storms at any address",
  description:
    "Did it hail at your house? Pick an address and a date: the radar's hail size estimate, storm reports nearby, the warnings that covered it and the radar picture, in a report you can print or save as a PDF.",
  alternates: { canonical: "/history" },
};

export default function HistoryPage() {
  return (
    <SubpageShell width="max-w-3xl">
      <header className="mb-5 sm:mb-6 print:hidden">
        <h1 className="text-xl font-semibold text-ink sm:text-2xl">
          <T>Storm history</T>
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-2">
          <T>
            {"Did it hail at your place? Pick an address and a day for the radar's hail estimate, storm reports nearby and the warnings that covered it, in a report you can print or save as a PDF."}
          </T>
        </p>
      </header>
      <Suspense>
        <StormHistoryReport />
      </Suspense>
    </SubpageShell>
  );
}
