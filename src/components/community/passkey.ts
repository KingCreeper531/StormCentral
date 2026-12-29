"use client";

import { useEffect, useState } from "react";
import type { Translator } from "@/lib/i18n/core";
import { post, Refusal, type In } from "../sign-in/form";
import { inOurApp } from "./google";

/** The library that turns what the browser gives into what goes over the line. Fetched where it's needed. */
const library = () => import("@simplewebauthn/browser");
type Asked<K extends "startAuthentication" | "startRegistration"> = { options: Parameters<Awaited<ReturnType<typeof library>>[K]>[0]["optionsJSON"] };

/** `site`: the address the server takes answers from, or null where it takes none. In our apps' windows it isn't switched on yet. */
const usable = (site: string | null) => site !== null && typeof window !== "undefined" && site === window.location.origin && !inOurApp() && !!window.PublicKeyCredential;

/** After this it counts as a no: nobody waits for a button that may not come, and none comes late under a finger. */
const SAYS_WITHIN_MS = 800;
async function deviceCan(site: string | null): Promise<boolean> {
  if (!usable(site)) return false;
  const says = window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false) ?? false;
  return Promise.race([says, new Promise<boolean>((ok) => setTimeout(() => ok(false), SAYS_WITHIN_MS))]);
}

/** Whether this device can sign in with a face, finger or PIN. Null until it's known; `site` undefined: the server hasn't said. */
export function useDevice(site: string | null | undefined): boolean | null {
  const [can, setCan] = useState<boolean | null>(null);
  useEffect(() => {
    if (site === undefined) return;
    let over = false;
    void deviceCan(site).then((yes) => {
      if (over) return;
      setCan(yes);
      // Safari wants its question asked right after the press.
      if (yes) void library().catch(() => {});
    });
    return () => {
      over = true;
    };
  }, [site]);
  return can;
}

/** What people call it on the device they hold. */
export function deviceWords(t: Translator): string {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  // An iPad says it's a Mac, but has a screen for fingers.
  if (/iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return t("Use Face ID or Touch ID");
  if (/Macintosh/.test(ua)) return t("Use Touch ID");
  if (/Windows/.test(ua)) return t("Use Windows Hello");
  return t("Use this device's fingerprint, face or PIN");
}

/** The browser's refusals in our words. */
function inWords(err: unknown, adding: boolean): Error {
  if (err instanceof Refusal) return err;
  const { name, code } = (err ?? {}) as { name?: string; code?: string };
  if (code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" || name === "InvalidStateError") return new Error("This device opens your account already.");
  if (name === "NotAllowedError" || name === "AbortError") return new Error(adding ? "It was cancelled, or took too long. Try again, or use another way." : "That didn't sign you in. If you haven't set this up on this device yet, sign in another way first.");
  if (code || name === "SecurityError" || name === "NotSupportedError") return new Error("This browser can't do that here. Use another way.");
  return err instanceof Error ? err : new Error("Something went wrong. Try again.");
}

async function answer(response: unknown, again: boolean): Promise<In> {
  try {
    return await post<In>("/api/auth/passkey/in", { response, again });
  } catch (err) {
    // The device needn't offer it again.
    const unknown = err instanceof Refusal && err.wrong.unknown;
    if (unknown) await (window.PublicKeyCredential as { signalUnknownCredential?: (o: object) => Promise<void> }).signalUnknownCredential?.(unknown).catch(() => {});
    throw err;
  }
}

/** Asks the device, and signs in. `again`: only shows that it's still them. */
export async function signInWithDevice(again = false): Promise<In> {
  try {
    const [{ startAuthentication }, { options }] = await Promise.all([library(), post<Asked<"startAuthentication">>("/api/auth/passkey/in", {})]);
    return await answer(await startAuthentication({ optionsJSON: options }), again);
  } catch (err) {
    throw inWords(err, false);
  }
}

/** Makes a key on this device. `own`: for whoever is signed in; `new`: for the account that `body` asks for. */
export async function addDevice(why: "own" | "new", body: object = {}): Promise<In> {
  try {
    const [{ startRegistration }, { options }] = await Promise.all([library(), post<Asked<"startRegistration">>(`/api/auth/passkey/${why}`, body)]);
    const response = await startRegistration({ optionsJSON: options });
    return await post<In>(`/api/auth/passkey/${why}`, { ...(why === "new" && body), response });
  } catch (err) {
    throw inWords(err, true);
  }
}

/** What was asked is good for a minute, so it's asked anew before that. After a while nobody is there. */
const ASK_AGAIN_MS = 50_000;
const ROUNDS = 12;

/** The browser's own suggestion in the field for the name: "Sign in as jamie". `field`: its name; only while it's in sight. */
export function useSuggestion(site: string | null, field: string, signedIn: (who: In) => void, failed: (error: string) => void) {
  const [on] = useState({ signedIn, failed });
  useEffect(() => {
    Object.assign(on, { signedIn, failed });
  });
  useEffect(() => {
    if (!usable(site)) return;
    let over = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = (ms: number, left: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => void round(left), ms);
    };
    const round = async (left: number) => {
      if (over || left === 0) return;
      const at = document.querySelector<HTMLInputElement>(`input[name="${field}"]`);
      // Not in sight, or somebody is at the device's own question at the moment.
      if (!at?.offsetParent || document.hidden || !document.hasFocus()) return later(1500, left);
      const { startAuthentication, browserSupportsWebAuthnAutofill } = await library();
      if (over || !(await browserSupportsWebAuthnAutofill())) return;
      const { options } = await post<Asked<"startAuthentication">>("/api/auth/passkey/in", {});
      if (over) return;
      later(ASK_AGAIN_MS, left - 1);
      // Ends without an answer as soon as another question is asked.
      const response = await startAuthentication({ optionsJSON: options, useBrowserAutofill: true, verifyBrowserAutofillInput: false }).catch(() => null);
      if (over || !response) return;
      clearTimeout(timer);
      await answer(response, false).then(on.signedIn, (err: Error) => (on.failed(err.message), later(1500, left - 1)));
    };
    void round(ROUNDS).catch(() => {});
    return () => {
      over = true;
      clearTimeout(timer);
      void library().then(({ WebAuthnAbortService }) => WebAuthnAbortService.cancelCeremony(), () => {});
    };
  }, [field, on, site]);
}
