import type { Metadata } from "next";
import { DeskPage } from "@/components/broadcast/desk/desk-page";

export const metadata: Metadata = {
  title: "Broadcast controls",
  robots: { index: false },
};

/** Broadcast mode's controls, which viewers don't see: setting the picture up and running it. */
export default function BroadcastDesk() {
  return <DeskPage />;
}
