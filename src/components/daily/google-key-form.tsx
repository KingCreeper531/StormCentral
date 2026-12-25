"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { Button } from "../ui/button";
import { rich } from "./rich";

const FIELD =
  "h-9 min-w-0 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 text-sm text-ink focus:border-line-strong pointer-coarse:h-11";

/** The person's own Google Weather API key: kept on this device, sent only to Google. */
export function GoogleKeyForm({ onDone }: { onDone: () => void }) {
  const t = useT();
  const saved = useAppStore((s) => s.googleKey);
  const setKey = useAppStore((s) => s.setGoogleKey);
  const [draft, setDraft] = useState(saved);
  const [show, setShow] = useState(false);
  return (
    <form
      className="border-t border-line py-3"
      onSubmit={(e) => {
        e.preventDefault();
        setKey(draft);
        onDone();
      }}
    >
      <p className="text-sm font-semibold text-ink">{t("Your Google Weather API key")}</p>
      <p className="mt-0.5 note">
        {t("It stays on this device and goes straight to Google, so it uses your own free allowance (10,000 calls a month).")}{" "}
        {rich(t("In {link}, enable the Weather API, then create a key under APIs & Services → Credentials."), {
          link: (
            <a href="https://console.cloud.google.com/apis/library/weather.googleapis.com" target="_blank" rel="noreferrer" className="text-ink underline underline-offset-2">
              Google Cloud
            </a>
          ),
        })}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <input
            type={show ? "text" : "password"}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="AIza…"
            aria-label={t("Google Weather API key")}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className={cn(FIELD, "w-full pr-10 pointer-coarse:text-base")}
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? t("Hide key") : t("Show key")}
            className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-ink-2 hover:text-ink"
          >
            {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
        <Button type="submit" variant="primary" disabled={!draft.trim()}>
          {t("Save")}
        </Button>
        {saved && (
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              setKey("");
              setDraft("");
            }}
          >
            {t("Remove")}
          </Button>
        )}
      </div>
    </form>
  );
}
