"use client";

import { useDialogPart } from "@/hooks/use-dialog-part";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import { DialogWaits } from "../ui/dialog-waits";

const loadReportForm = () => import("./report-form").then((m) => m.ReportForm);

/** The weather report form, where someone opens it. Once it's here it stays, with what they wrote. */
export function Composer() {
  const t = useT();
  const open = useAppStore((s) => s.composerOpen);
  const setOpen = useAppStore((s) => s.setComposerOpen);
  const { Part, failed, gone, retry } = useDialogPart(loadReportForm, open);
  if (Part) return <Part />;
  return open ? <DialogWaits name={t("Report weather")} failed={failed} gone={gone} onRetry={retry} onClose={() => setOpen(false)} /> : null;
}
