import type { Metadata } from "next";
import { Suspense } from "react";
import { StormHistoryReport } from "@/components/history/storm-history";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { PageHead } from "@/components/ui/section";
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
      <PageHead title={<T>Storm history</T>} className="print:hidden">
        <T>
          {"Did it hail at your place? Pick an address and a day for the radar's hail estimate, storm reports nearby and the warnings that covered it, in a report you can print or save as a PDF."}
        </T>
      </PageHead>
      <Suspense>
        <StormHistoryReport />
      </Suspense>
    </SubpageShell>
  );
}
