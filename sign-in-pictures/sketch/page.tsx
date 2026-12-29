import { Suspense } from "react";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { Sketch } from "./sketch";
export default function Page() {
  return (
    <SubpageShell width="max-w-none px-0 md:px-0">
      <Suspense><Sketch /></Suspense>
    </SubpageShell>
  );
}
