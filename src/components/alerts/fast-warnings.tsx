"use client";

import { Bell, Copy, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { useNow } from "@/hooks/use-now";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { kindsOf, trialRows, trialText } from "@/lib/native/push-trial";
import { nativeAlerts, type NativePush, type PushTestResult } from "@/lib/native/storm-alerts";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Toggle } from "../ui/toggle";

/** How long a test may take before the page stops saying that it's on its way. */
const LATE_MS = 60_000;

const PROBLEM: Record<NonNullable<NativePush["problem"]>, string> = {
  google: "Google hasn't answered yet. The phone asks again within the hour.",
  server: "Our server couldn't set it up yet. The phone tries again by itself.",
  off: "Our server isn't sending warnings right now. The regular check goes on.",
  phone: "This phone couldn't set it up. The phone tries again by itself.",
};

const RESULT: Record<Exclude<PushTestResult, "sent">, string> = {
  again: "Our server didn't know this phone any more. The phone is registering again, so try once more in a minute.",
  limit: "That was the last test for this hour.",
  off: PROBLEM.off,
  failed: "The test couldn't be sent. Check the connection and try again.",
};

const seconds = (ms: number, t: Translator) => (ms / 1000).toLocaleString(t.locale, { maximumFractionDigits: ms < 9950 ? 1 : 0 });

function stateLine(push: NativePush, t: Translator): string | null {
  if (push.state === "noGoogle") return null;
  if (push.leaving) return t("Off. The phone keeps asking our server to forget it until the server confirms.");
  if (push.state === "off") return null;
  if (push.state === "paused") return t("Paused, because notifications are off.");
  if (push.state === "ready") return t("Ready.");
  return push.problem ? t(PROBLEM[push.problem]) : t("Getting ready. This needs a connection.");
}

/** What became of the last test message. */
function testLine(test: NativePush["test"], now: number, t: Translator): string | null {
  if (!test) return null;
  if (test.took != null) return t("The test arrived {n} s after it was sent.", { n: seconds(test.took, t) });
  if (now < test.at) return t("It's sent in a minute. You can lock the phone now.");
  return now - test.at < LATE_MS ? t("Sent. Waiting for it to arrive.") : t("The test hasn't arrived yet. It may still come.");
}

/**
 * Warnings that our server wakes the phone for (android/.../PushRegistration.java). Only builds for trying it on a real
 * phone tell the page about it, so nobody else sees this.
 */
export function FastWarnings({ push, refresh }: { push: NativePush; refresh: () => void }) {
  const t = useT();
  const now = useNow(1000);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PushTestResult | null>(null);
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const { trial } = push;
  const ready = push.state === "ready";
  const settling = push.leaving || push.state === "waiting";
  const expecting = !!push.test && push.test.took == null && now - push.test.at < LATE_MS;
  const line = stateLine(push, t);
  const tested = result && result !== "sent" ? t(RESULT[result]) : testLine(push.test, now, t);
  const { tests, warnings, shown } = kindsOf(trial.log);

  // The regular look at the phone's status is too slow for something that is just happening.
  useEffect(() => {
    if (!settling && !expecting) return;
    const every = setInterval(refresh, 2000);
    return () => clearInterval(every);
  }, [settling, expecting, refresh]);

  const change = async (what: Promise<unknown>) => {
    setBusy(true);
    await what.catch(() => {});
    setBusy(false);
    refresh();
  };
  const test = (later: boolean) => {
    setResult(null);
    void change(
      nativeAlerts.pushTest({ later }).then(
        (r) => setResult(r.result),
        () => setResult("failed"),
      ),
    );
  };
  const copy = () =>
    navigator.clipboard.writeText(trialText(trial, push.unreadable)).then(
      () => setCopied("yes"),
      () => setCopied("failed"),
    );

  return (
    <div className="mt-3 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 py-2.5 note">
      <Toggle
        label={t("Fast warnings (trial)")}
        checked={push.on}
        onChange={(on) => void change(nativeAlerts.pushSwitch({ on }))}
        blocked={push.state === "noGoogle" ? t("Fast warnings need Google Play services, which this phone doesn't have. The regular check goes on.") : null}
      />
      <p>
        {t(
          "Our server wakes the phone for a new warning, usually a minute or two after it's issued. It can be late or never arrive, and this is not an official warning system. The regular check stays on as a backup.",
        )}
      </p>
      {line && (
        <p className="mt-2 font-medium text-ink" aria-live="polite">
          {line}
        </p>
      )}
      {push.on && (
        <>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => test(false)} disabled={!ready || busy}>
              <Bell className="size-4" aria-hidden />
              {t("Send a test")}
            </Button>
            <Button size="sm" onClick={() => test(true)} disabled={!ready || busy}>
              {t("Send a test in a minute")}
            </Button>
          </div>
          {tested && (
            <p className="mt-2" aria-live="polite">
              {tested}
            </p>
          )}
          <div className="mt-2 border-t border-line pt-1">
            <Toggle label={t("Also follow places with warnings right now")} checked={trial.follow} onChange={(follow) => void change(nativeAlerts.pushTrial({ follow }))} />
            <p>{t("Only for the trial. Their messages show up silently as a trial, never as a warning. The phone picks new places every hour.")}</p>
            {trial.follow && <p className="mt-1">{t("Following now: {n}", { n: trial.places })}</p>}
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full tabular-nums">
              <caption className="pb-1.5 text-left">{t("Messages so far")}</caption>
              <thead>
                <tr className="border-b border-line text-right [&>th]:pb-1 [&>th]:font-normal">
                  <th scope="col" className="text-left">
                    {t("Phone")}
                  </th>
                  <th scope="col">{t("Arrived")}</th>
                  <th scope="col" className="pl-2">
                    {t("In 30 s")}
                  </th>
                  <th scope="col" className="pl-2">
                    {t("Slowest")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {trialRows(trial.log).map((r) => (
                  <tr key={r.label} className="text-right [&>td]:py-1">
                    <th scope="row" className="py-1 text-left font-normal text-ink-2">
                      {t(r.label)}
                      {r.verdict !== "open" && <span className={cn("ml-1.5 font-medium", r.verdict === "good" ? "text-go" : "text-nogo")}>{r.verdict === "good" ? t("Passed") : t("Not passed")}</span>}
                      {r.lowered > 0 && <span className="block text-nogo">{t("Not treated as urgent: {n}", { n: r.lowered })}</span>}
                    </th>
                    <td>{r.count}</td>
                    <td className="pl-2">{r.onTime}</td>
                    <td className="pl-2">{r.slowest == null ? "–" : `${seconds(r.slowest, t)} s`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2">{t("Warnings that arrived: {n}. Of those, with something to show: {shown}. Never arrived: {missed}.", { n: warnings, shown, missed: trial.missed })}</p>
          {trial.tests > 0 && <p className="mt-1">{t("Tests sent: {sent}. Arrived: {n}.", { sent: trial.tests, n: tests })}</p>}
          {trial.pause > 0 && <p className="mt-1">{t("Longest pause between two regular checks: {n} min", { n: Math.round(trial.pause / 60_000) })}</p>}
          {push.unreadable > 0 && <p className="mt-1">{t("Messages the phone couldn't read: {n}", { n: push.unreadable })}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void copy()} disabled={!trial.log.length}>
              <Copy className="size-4" aria-hidden />
              {copied === "yes" ? t("Copied") : t("Copy the results")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void change(nativeAlerts.pushTrial({ startOver: true }))} disabled={!trial.log.length || busy}>
              <RotateCcw className="size-4" aria-hidden />
              {t("Count from zero")}
            </Button>
          </div>
          {copied === "failed" && <p className="mt-2 text-nogo">{t("Couldn't copy the results.")}</p>}
        </>
      )}
    </div>
  );
}
