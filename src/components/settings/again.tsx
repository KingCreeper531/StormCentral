"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { GoogleButton, goToGoogle, inOurApp, useServerWays } from "../community/google";
import { errorText } from "../community/moderation";
import { deviceWords, signInWithDevice, useDevice } from "../community/passkey";
import { Button } from "../ui/button";
import { HERE, type Ways } from "./google-panel";

/** An account without a password shows that it's still them by signing in once more, the way they do. */
export function Again({ ways }: { ways: Ways }) {
  const t = useT();
  const can = useDevice(useServerWays()?.passkeys);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = (go: () => Promise<{ error?: string }>) => {
    setError(null);
    setBusy(true);
    go()
      .then((no) => (no.error ? setError(no.error) : setDone(true)), (err: Error) => setError(err.message))
      .finally(() => setBusy(false));
  };
  if (done)
    return (
      <p role="status" className="note">
        {t("Thank you. You can go on now.")}
      </p>
    );
  const device = can && ways.passkeys.length > 0;
  const google = ways.google && !inOurApp();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {device && (
          <Button disabled={busy} onClick={() => start(() => signInWithDevice(true).then(() => ({})))}>
            {deviceWords(t)}
          </Button>
        )}
        {google && <GoogleButton busy={busy} onClick={() => start(() => goToGoogle({ why: "again", next: HERE }))} />}
      </div>
      {!device && !google && <p className="note">{t("Sign out, then sign in again with a code by email.")}</p>}
      {error && (
        <p role="alert" className="note">
          {errorText(t, error)}
        </p>
      )}
    </div>
  );
}
