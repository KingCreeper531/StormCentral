"use client";

import { useDialogPart } from "@/hooks/use-dialog-part";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import { DialogFailed } from "../ui/dialog-failed";

const loadReportForm = () => import("./report-form").then((m) => m.ReportForm);

/** The weather report form, where someone opens it. Once it's here it stays, with what they wrote. */
export function Composer() {
  const t = useT();
  const open = useAppStore((s) => s.composerOpen);
  const setOpen = useAppStore((s) => s.setComposerOpen);
  const { Part, failed, retry } = useDialogPart(loadReportForm, open);
  if (Part) return <Part />;
  return failed ? <DialogFailed name={t("Report weather")} onRetry={retry} onClose={() => setOpen(false)} /> : null;
}
