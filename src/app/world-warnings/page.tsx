import type { Metadata } from "next";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { WorldCountries } from "@/components/world/countries";

export const metadata: Metadata = { title: "Official warnings of other countries" };

export default function WorldWarningsPage() {
  return (
    <SubpageShell width="max-w-3xl">
      <WorldCountries />
    </SubpageShell>
  );
}
