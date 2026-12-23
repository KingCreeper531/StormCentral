"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { layerLink } from "@/lib/pro/layers/share";
import { PUBLIC_APP_URL } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { Button } from "../../ui/button";
import { INPUT, NOTE } from "./fields";

/** The link that holds a layer, copied as it opens; it can be copied by hand too. */
export function ShareLayer({ code, onClose }: { code: string; onClose: () => void }) {
  const t = useT();
  const link = layerLink(code, PUBLIC_APP_URL);
  const [copied, setCopied] = useState<boolean | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
      field.current?.focus();
      field.current?.select();
    }
  };
  useEffect(() => {
    void navigator.clipboard?.writeText(link).then(
      () => setCopied(true),
      () => setCopied(false),
    );
    // Only as it opens: a change of the layer waits for the button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Something changed since it was copied.
  const [first] = useState(link);
  const old = copied && link !== first;
  return (
    <div role="group" aria-label={t("Share this layer")} className="space-y-1.5 rounded-[var(--radius-control)] border border-line bg-surface-2 p-2.5">
      <div className="flex gap-1.5">
        <input ref={field} readOnly aria-label={t("Link to this layer")} value={link} onFocus={(e) => e.target.select()} className={cn(INPUT, "flex-1 bg-surface-1 font-mono")} />
        <Button size="sm" onClick={() => void copy()}>
          <Copy className="size-3.5" aria-hidden />
          {t("Copy")}
        </Button>
      </div>
      <p role="status" className={cn(NOTE, "flex items-start gap-1.5")}>
        {copied && !old && <Check className="mt-0.5 size-3.5 shrink-0 text-go" aria-hidden />}
        <span>
          {copied && !old ? t("Link copied.") : t("Copy this link to share the layer.")} {t("The whole layer is in it. Whoever opens it sees it before keeping it. Your place isn't in it.")}
        </span>
      </p>
      <Button size="sm" variant="ghost" onClick={onClose}>
        {t("Close")}
      </Button>
    </div>
  );
}
