"use client";

import { useT } from "@/lib/i18n/use-t";
import { useProStore } from "@/store/pro-store";
import { Toggle } from "../ui/toggle";

/** With Professional mode on: whether its toolbar shows the Guide button. */
export function GuideButton() {
  const guideButton = useProStore((s) => s.guideButton);
  const setGuideButton = useProStore((s) => s.setGuideButton);
  const t = useT();
  return (
    <div className="mt-3">
      <Toggle label={t("Guide button")} checked={guideButton} onChange={setGuideButton} />
      <p className="note">
        {t("Shows a Guide button in Pro's toolbar: an optional tour of the workspace and what every product, tool and term means. Nothing opens unless you press it.")}
      </p>
    </div>
  );
}
