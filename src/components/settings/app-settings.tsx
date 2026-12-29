"use client";

import { Monitor, Moon, Sun, UserRound } from "lucide-react";
import Link from "@/components/ui/link";
import { useEffect, useSyncExternalStore } from "react";
import { hostSnapshot, type Host } from "./host";
import { GITHUB_REPO } from "@/lib/platform";
import { LANGS, type LangPref } from "@/lib/i18n/lang";
import { useT } from "@/lib/i18n/use-t";
import type { SettingFor, SettingsTab } from "@/lib/settings-search";
import type { ThemePref } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { selectActiveTheme, useAddonsStore } from "@/store/addons-store";
import { useAppStore } from "@/store/app-store";
import { useSession } from "@/hooks/queries";
import { preloadPart, usePart } from "@/hooks/use-part";
import { useSyncOn } from "@/hooks/use-sync-on";
import { useSoon } from "@/hooks/use-soon";
import { buttonClass, TEXT_LINK } from "../ui/button";
import { Skeleton } from "../ui/misc";
import { PartFailed } from "../ui/part-failed";
import { Section, Sections } from "../ui/section";
import { Segmented } from "../ui/segmented";
import { Tabs } from "../ui/tabs";
import { Row } from "./row";
import { SettingsSearch } from "./settings-search";
import { ThemePicker } from "./theme-picker";

function AppearancePanel({ onBrowse }: { onBrowse: () => void }) {
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const custom = useAddonsStore(selectActiveTheme);
  const t = useT();
  return (
    <Section title={t("Appearance")}>
      {/* Both words, so the row is findable whichever language is showing. */}
      <Row label={t.lang === "es" ? "Idioma" : "Language / Idioma"}>
        <Segmented<LangPref>
          ariaLabel={t("Language")}
          stretch
          value={language}
          onChange={setLanguage}
          options={LANGS.map((l) => ({ value: l.id, label: l.id === "auto" ? t("Automatic") : l.label }))}
        />
      </Row>
      <LatePart load={loadTextSize} className="h-[5.5rem] sm:h-14" />
      <Row label={t("Mode")}>
        <Segmented<ThemePref>
          ariaLabel={t("Theme")}
          stretch
          value={theme}
          onChange={setTheme}
          options={[
            {
              value: "system",
              disabled: !!custom,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Monitor className="size-3.5" aria-hidden /> {t("System")}
                </span>
              ),
            },
            {
              value: "light",
              disabled: !!custom,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Sun className="size-3.5" aria-hidden /> {t("Light")}
                </span>
              ),
            },
            {
              value: "dark",
              disabled: !!custom,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Moon className="size-3.5" aria-hidden /> {t("Dark")}
                </span>
              ),
            },
          ]}
        />
      </Row>
      <p className="note">
        {custom
          ? custom.followSun
            ? t("\"{name}\" is light while the sun is up and dark at night.", { name: custom.name })
            : custom.base === "light"
              ? t("\"{name}\" sets its own light mode while it's on.", { name: custom.name })
              : t("\"{name}\" sets its own dark mode while it's on.", { name: custom.name })
          : t("System follows your device's light or dark setting.")}
      </p>
      <div className="mt-4 border-t border-line pt-4">
        <p className="mb-2 text-sm text-ink">{t("Color theme")}</p>
        <ThemePicker onBrowse={onBrowse} />
      </div>
    </Section>
  );
}

const noSubscribe = () => () => {};
const loadTextSize = () => import("./text-size-row").then((m) => m.TextSizeRow);

type Tab = SettingsTab;
const SECTIONS: Tab[] = ["general", "alerts", "account", "addons", "app"];

// The open section lives in the URL hash (#addons), so links and Back work.
function subscribeHash(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}
const hashSection = (): Tab => {
  const h = window.location.hash.slice(1) as Tab;
  return SECTIONS.includes(h) ? h : "general";
};
function openSection(s: Tab) {
  history.replaceState(null, "", s === "general" ? window.location.pathname + window.location.search : `#${s}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

function SignedOutAccount() {
  const t = useT();
  return (
    <Section>
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
        <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-surface-2 text-ink-2">
          <UserRound className="size-4" aria-hidden />
        </span>
        <p className="min-w-0 flex-1 text-sm text-ink-2">{t("Sign in to post spotter reports and set a profile picture, name and bio.")}</p>
        <Link href="/login?next=%2Fsettings%23account" className={buttonClass("primary")}>
          {t("Sign in")}
        </Link>
      </div>
    </Section>
  );
}

/** The tabs that aren't open first, each with its own code. */
const TAB_CODE: Record<Exclude<Tab, "general">, () => Promise<React.ComponentType>> = {
  alerts: () => import("./alerts-tab").then((m) => m.AlertsTab),
  account: () => import("./account-tab").then((m) => m.AccountTab),
  addons: () => import("./addons-panel").then((m) => m.AddonsSection),
  app: () => import("./app-tab").then((m) => m.AppTab),
};

const loadRest = () => import("./general-rest").then((m) => m.GeneralRest);

function LatePart({ load, className }: { load: () => Promise<React.ComponentType>; /** Its room until it's here: high enough that nothing under it is seen to move. */ className: string }) {
  const t = useT();
  const { Part, failed, gone, retry } = usePart(load);
  if (Part) return <Part />;
  if (failed) return <PartFailed text={t("{page} couldn't be loaded. Check your connection.", { page: t("Settings") })} gone={gone} onRetry={retry} className="min-h-64" />;
  return <Skeleton className={cn("w-full", className)} />;
}

/** /settings: grouped into tabs so each screen stays short. Stored on this device. */
export function AppSettings() {
  const hydrated = useAppStore((s) => s.hydrated);
  const section = useSyncExternalStore(subscribeHash, hashSection, () => "general" as Tab);
  const host = useSyncExternalStore(noSubscribe, hostSnapshot, () => "web" as Host);
  const signedIn = !!useSession().data;
  const synced = useSyncOn();
  const t = useT();
  // The other tabs' code comes once the page is quiet, or with the finger or pointer on them.
  const soon = useSoon();
  useEffect(() => {
    if (soon) for (const load of Object.values(TAB_CODE)) void preloadPart(load);
  }, [soon]);
  if (!hydrated) return <Skeleton className="h-96 w-full" />;
  const tabs = [
    { value: "general" as const, label: t("General") },
    { value: "alerts" as const, label: t("Alerts") },
    { value: "account" as const, label: t("Account") },
    { value: "addons" as const, label: t("Add-ons") },
    ...(host === "web" ? [] : [{ value: "app" as const, label: t("App") }]),
  ];
  const current = tabs.some((tab) => tab.value === section) ? section : "general";
  const here = new Set<SettingFor>([signedIn ? "signed-in" : "signed-out", ...(host === "web" ? [] : [host])]);
  return (
    <SettingsSearch here={here} onOpen={openSection}>
      <div className="no-scrollbar -mx-4 mb-5 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0 vivid:rounded-[var(--radius-panel)] vivid:border vivid:bg-surface-1 vivid:sm:px-4">
        <Tabs<Tab> ariaLabel={t("Settings sections")} items={tabs} value={current} onChange={openSection} onNear={(tab) => tab !== "general" && void preloadPart(TAB_CODE[tab])} className="gap-5" />
      </div>
      <Sections rule={false} role="tabpanel">
        {current === "general" && (
          <>
            <AppearancePanel onBrowse={() => openSection("addons")} />
            <LatePart load={loadRest} className="h-[150vh]" />
          </>
        )}
        {current === "account" && !signedIn ? <SignedOutAccount /> : current !== "general" && <LatePart key={current} load={TAB_CODE[current]} className="h-96" />}
        <p className="page-section note flex flex-wrap items-center gap-x-4 pt-3 [&>span]:py-1.5">
          <span>{synced ? t("Settings are saved on this device and synced with your account.") : t("Settings are saved on this device.")}</span>
          <a href={`https://github.com/${GITHUB_REPO}/releases/latest`} target="_blank" rel="noreferrer" className={TEXT_LINK}>
            {t("Latest version and release notes")}
          </a>
          <Link href="/privacy" className={TEXT_LINK}>
            {t("Privacy policy")}
          </Link>
        </p>
      </Sections>
    </SettingsSearch>
  );
}
