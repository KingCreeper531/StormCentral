"use client";

import { ChevronLeft, CircleAlert, Fingerprint, Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { qk, useSession } from "@/hooks/queries";
import { useT } from "@/lib/i18n/use-t";
import { rememberWay } from "@/lib/sign-in-way";
import { errorText } from "../community/moderation";
import { addDevice, deviceWords, useDevice } from "../community/passkey";
import { Button } from "../ui/button";
import { FOOT, goStep, LEAD, LEAVING, post, SignInForm, TextField, TITLE, untilLeft, useSignedIn, type In } from "./form";
import { Instead } from "./instead";
import { useWays } from "./steps";

/** One press for the device's own question. Says below it when nothing came of it. */
export function DeviceButton({ act, disabled, primary }: { act: () => Promise<unknown>; disabled?: boolean; primary?: boolean }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        variant={primary ? "primary" : undefined}
        disabled={disabled}
        aria-busy={busy}
        className="min-h-11 w-full border-line-strong text-[0.9375rem] whitespace-normal"
        onClick={() => {
          if (busy) return;
          setError(null);
          setBusy(true);
          act()
            .then(untilLeft(() => setBusy(false)))
            .catch((err: Error) => (setBusy(false), setError(err.message)));
        }}
      >
        {busy ? <Loader2 className="size-[1.125rem] animate-spin" aria-hidden /> : <Fingerprint className="size-[1.125rem]" aria-hidden />}
        {deviceWords(t)}
      </Button>
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-sm leading-5 text-ink">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-nogo" aria-hidden />
          {errorText(t, error)}
        </p>
      )}
    </>
  );
}

/** A new account without a password: a name, an address, and the device's question. */
export function CreateWithDevice({ next }: { next: string | null }) {
  const t = useT();
  const signedIn = useSignedIn();
  const { code } = useWays();
  const box = useRef<HTMLDivElement>(null);
  // From the button that brought them here, which has just gone.
  useEffect(() => box.current?.querySelector("input")?.focus({ preventScroll: true }), []);
  return (
    <div ref={box}>
      <button type="button" onClick={() => goStep(null)} className="-mt-1 mb-2 flex min-h-8 items-center gap-0.5 text-sm font-semibold text-accent hover:underline pointer-coarse:min-h-11">
        <ChevronLeft className="-ml-1 size-4" aria-hidden />
        {t("Other ways to sign in")}
      </button>
      <h1 className={TITLE}>{t("Create an account")}</h1>
      <p className={LEAD}>{t("Without a password: you sign in the way you unlock this device. Your face, fingerprint and PIN never leave it. Your device may call this a “passkey”.")}</p>
      <SignInForm
        go={deviceWords(t)}
        send={async ({ email, username }) => {
          const mine = await addDevice("new", { email, username });
          rememberWay("passkey");
          return signedIn(next, mine);
        }}
      >
        {(wrong) => (
          <>
            <TextField name="email" label={t("Email")} hint={code ? t("Check it's right: if you lose this device, we send a code there to let you in. If it's wrong, you could lose the account.") : t("This server can't send email: if you lose this device, you can't get back in. Once you're signed in, add a password in Settings.")} wrong={wrong} type="email" inputMode="email" required autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            <TextField name="username" label={t("Username")} hint={t("This is the name others see on your reports.")} wrong={wrong} required maxLength={24} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </>
        )}
      </SignInForm>
    </div>
  );
}

/** Goes on after somebody signed in with what they typed. Where this device could do it by itself, that's offered first: once for each account. */
export function useOnward() {
  const signedIn = useSignedIn();
  const qc = useQueryClient();
  const can = useDevice(useWays().passkeys);
  return async (next: string | null, mine: In) => {
    const offer = can && (await Promise.race([post<{ offer: boolean }>("/api/auth/passkey/offered", {}).then((r) => r.offer, () => false), new Promise<boolean>((ok) => setTimeout(() => ok(false), 3000))]));
    if (!offer) return signedIn(next, mine);
    if (mine.user) qc.setQueryData(qk.session, mine.user);
    else void qc.invalidateQueries({ queryKey: qk.session });
    goStep("offer", true, next ?? undefined);
    return LEAVING;
  };
}

export function Offer({ next }: { next: string | null }) {
  const t = useT();
  const signedIn = useSignedIn();
  const user = useSession().data;
  const on = () => signedIn(next, { user });
  return (
    <Instead title={t("Sign in faster next time?")} Icon={Fingerprint}>
      <p className={LEAD}>{t("Then you sign in on this device the way you unlock it, without typing anything. Your face, fingerprint and PIN never leave it. Your device may call this a “passkey”.")}</p>
      <p className={LEAD}>{t("Only do this on a device that's yours.")}</p>
      <div className="mt-5 space-y-2.5">
        <DeviceButton
          primary
          act={async () => {
            await addDevice("own");
            rememberWay("passkey");
            return on();
          }}
        />
        <Button onClick={on} className="min-h-11 w-full border-line-strong text-[0.9375rem]">
          {t("No, thanks")}
        </Button>
      </div>
      <p className={FOOT}>{t("You can change this any time in Settings, Account.")}</p>
    </Instead>
  );
}
