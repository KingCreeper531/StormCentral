"use client";

import { Download, RefreshCw } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n/use-t";
import { appUpdaterAvailable, checkForUpdate, installedVersion, type AvailableUpdate } from "@/lib/native/app-update";
import { appUpdater, type UpdaterStatus } from "@/lib/native/app-updater";
import { desktopBridge, type DesktopUpdateStatus } from "@/lib/native/desktop";
import { GITHUB_REPO } from "@/lib/platform";
import { UpdateButton } from "../shell/update-button";
import { Button, buttonClass } from "../ui/button";
import { Toggle } from "../ui/toggle";
import { Section } from "../ui/section";
import { DesktopSettings } from "./desktop-settings";
import { hostSnapshot, type Host } from "./host";

const noSubscribe = () => () => {};

type Check =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "current"; latest: string | null }
  | { kind: "downloading"; latest: string | null }
  | { kind: "ready"; latest: string | null }
  | { kind: "available"; update: AvailableUpdate }
  /** The Mac app: it can't install updates, so it offers the download. */
  | { kind: "download"; latest: string | null; url: string }
  | { kind: "store" }
  | { kind: "error" };

const fromDesktop = (s: DesktopUpdateStatus): Check =>
  s.state === "store"
    ? { kind: "store" }
    : s.state === "available" && s.downloadUrl?.startsWith("https://")
      ? { kind: "download", latest: s.latest, url: s.downloadUrl }
      : s.state === "ready"
        ? { kind: "ready", latest: s.latest }
        : s.state === "downloading"
          ? { kind: "downloading", latest: s.latest }
          : s.state === "error"
            ? { kind: "error" }
            : { kind: "current", latest: s.latest };

/** Android 0.4.3+: in-app install and the automatic-updates switch. */
function useInAppUpdates(host: Host) {
  const available = useSyncExternalStore(noSubscribe, appUpdaterAvailable, () => false) && host === "android";
  const [status, setStatus] = useState<UpdaterStatus | null>(null);
  useEffect(() => {
    if (!available) return;
    let live = true;
    void appUpdater.status().then((s) => live && setStatus(s), () => {});
    return () => {
      live = false;
    };
  }, [available]);
  const setAuto = (enabled: boolean) => {
    setStatus((s) => (s ? { ...s, auto: enabled } : s));
    void appUpdater.setAuto({ enabled }).catch(() => {});
  };
  return { available, status, setAuto };
}

/** Installed version and a "Check for updates" button (Windows and Android apps). */
function UpdatesPanel() {
  const host = useSyncExternalStore(noSubscribe, hostSnapshot, () => "web" as Host);
  const [version, setVersion] = useState<string | null>(null);
  const [check, setCheck] = useState<Check>({ kind: "idle" });
  const inApp = useInAppUpdates(host);
  const [installText, setInstallText] = useState<string | null>(null);
  const t = useT();

  useEffect(() => {
    let live = true;
    if (host === "android") void installedVersion().then((v) => live && setVersion(v), () => {});
    if (host === "desktop") {
      // Opening Settings checks once, so the version and any newer release show right away.
      const bridge = desktopBridge();
      if (bridge?.checkForUpdates) {
        void bridge.checkForUpdates().then(
          (st) => {
            if (!live) return;
            setVersion(st.current);
            setCheck(fromDesktop(st));
          },
          () => {},
        );
      }
    }
    return () => {
      live = false;
    };
  }, [host]);


  const run = async () => {
    setCheck({ kind: "checking" });
    try {
      if (host === "desktop") {
        const bridge = desktopBridge();
        if (!bridge?.checkForUpdates) throw new Error("unsupported");
        const st = await bridge.checkForUpdates();
        setVersion(st.current);
        setCheck(fromDesktop(st));
      } else {
        const update = await checkForUpdate({ force: true });
        setCheck(update ? { kind: "available", update } : { kind: "current", latest: null });
      }
    } catch {
      setCheck({ kind: "error" });
    }
  };

  if (host === "web") return null;
  const releases = `https://github.com/${GITHUB_REPO}/releases/latest`;
  const legacyDesktop = host === "desktop" && !desktopBridge()?.checkForUpdates;

  return (
    <Section title={t("Updates")} subtitle={version ? `Storm Central ${version}` : undefined}>
      <div className="flex flex-wrap items-center gap-3">
        {check.kind === "ready" ? (
          <Button variant="primary" onClick={() => void desktopBridge()?.installUpdate?.()}>
            <Download className="size-4" aria-hidden />
            {t("Restart to install {version}", { version: check.latest ?? "" })}
          </Button>
        ) : check.kind === "available" && inApp.available ? (
          <UpdateButton version={check.update.version} size="md" onStatus={setInstallText} />
        ) : check.kind === "available" ? (
          <a href={check.update.apkUrl} className={buttonClass("primary")}>
            <Download className="size-4" aria-hidden />
            {t("Download {version}", { version: check.update.version })}
          </a>
        ) : check.kind === "download" ? (
          // The desktop app opens other sites in the default browser.
          <a href={check.url} target="_blank" rel="noreferrer" className={buttonClass("primary")}>
            <Download className="size-4" aria-hidden />
            {t("Download {version}", { version: check.latest ?? "" })}
          </a>
        ) : check.kind === "store" ? null : legacyDesktop ? (
          <a href={releases} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
            {t("Open the Releases page")}
          </a>
        ) : (
          <Button onClick={() => void run()} disabled={check.kind === "checking" || check.kind === "downloading"}>
            <RefreshCw className={check.kind === "checking" ? "size-4 animate-spin" : "size-4"} aria-hidden />
            {check.kind === "checking" ? t("Checking") : t("Check for updates")}
          </Button>
        )}
        <p role="status" className="text-sm text-ink-2">
          {check.kind === "current" && t("You have the latest version.")}
          {check.kind === "store" && t("This copy updates through the Microsoft Store, which installs new versions automatically.")}
          {check.kind === "downloading" &&
            (check.latest
              ? t("Downloading {version}. You'll be asked to restart when it's ready.", { version: check.latest })
              : t("Downloading the update. You'll be asked to restart when it's ready."))}
          {check.kind === "ready" && t("The update is downloaded.")}
          {check.kind === "available" &&
            (installText ??
              (inApp.available
                ? t("Version {version} is available. Your settings stay.", { version: check.update.version })
                : t("Version {version} is available. Install it over this one; your settings stay.", { version: check.update.version })))}
          {check.kind === "download" &&
            (desktopBridge()?.platform === "linux"
              ? t("Version {version} is available. Install it over this one; your settings stay.", { version: check.latest ?? "" })
              : t("Version {version} is available. Open the download and drag Storm Central to Applications to replace this copy; your settings stay.", {
                  version: check.latest ?? "",
                }))}
          {check.kind === "error" && t("Couldn't reach GitHub. Check your connection and try again.")}
        </p>
      </div>
      {inApp.available && inApp.status && (
        <div className="mt-3 border-t border-line pt-1">
          <Toggle label={t("Install updates automatically")} checked={inApp.status.auto} onChange={inApp.setAuto} />
          <p className="note">
            {inApp.status.auto
              ? inApp.status.silent
                ? t("New versions install in the background while you're not using the app.")
                : t("New versions download in the background; Android asks you to tap Install. After the first in-app update, Android 12 and newer install them without asking.")
              : t("You'll get a notification when a new version is out.")}
          </p>
          {inApp.status.state === "failed" && inApp.status.error && <p className="mt-1 text-[0.84375rem] text-nogo">{inApp.status.error}</p>}
        </div>
      )}
      <p className="note mt-3">
        {host === "desktop" && check.kind === "store"
          ? t("Microsoft Store apps update in the background.")
          : host === "desktop"
          ? t("The app also checks on its own when it starts and every few hours.")
          : inApp.available
            ? t("The app checks every few hours, and when it opens.")
            : t("The app also checks when it opens and shows a notice when a new version is out.")}
      </p>
    </Section>
  );
}

/** The installed apps' own tab. */
export function AppTab() {
  return (
    <>
      <UpdatesPanel />
      <DesktopSettings />
    </>
  );
}
