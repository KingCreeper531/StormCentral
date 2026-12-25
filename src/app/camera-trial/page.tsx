import type { Metadata } from "next";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { CameraTrial } from "@/components/sky/camera-trial";
import { PageHead } from "@/components/ui/section";
import { T } from "@/components/ui/t";

export const metadata: Metadata = { title: "Storms in the camera: a trial", robots: { index: false } };

/** Whether a storm can be marked honestly in a phone's camera picture (research/camera-view). Not linked from anywhere. */
export default function CameraTrialPage() {
  return (
    <SubpageShell width="max-w-xl">
      <PageHead title={<T>Storms in the camera: a trial</T>} />
      <CameraTrial />
    </SubpageShell>
  );
}
