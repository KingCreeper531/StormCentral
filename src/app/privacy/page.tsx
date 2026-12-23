import type { Metadata } from "next";
import { PrivacyPolicy } from "@/components/shell/privacy-policy";
import { SubpageShell } from "@/components/shell/subpage-shell";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What Storm Central handles, why, and the control you have over it.",
  alternates: { canonical: "/privacy" },
};

/** Plain-language privacy policy (also the Microsoft Store's privacy policy URL). */
export default function PrivacyPage() {
  return (
    <SubpageShell width="max-w-[760px]">
      <PrivacyPolicy />
    </SubpageShell>
  );
}
