import type { Metadata } from "next";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { PageHead, Section } from "@/components/ui/section";
import { T } from "@/components/ui/t";
import { Guidelines } from "../about";

export const metadata: Metadata = {
  title: "Community guidelines",
  description: "The rules for reports, comments and profiles on Storm Central's spotter network.",
  alternates: { canonical: "/community/guidelines" },
};

/** The rules people accept when they make an account (community/auth-form.tsx). */
export default function GuidelinesPage() {
  return (
    <SubpageShell width="max-w-[760px]">
      <PageHead title={<T>Community guidelines</T>}>
        <T>Everyone with an account agrees to these. The spotter network is for people 13 and older.</T>
      </PageHead>
      <Section>
        <Guidelines />
      </Section>
    </SubpageShell>
  );
}
