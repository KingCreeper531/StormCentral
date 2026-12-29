import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { codeFor, keepWho } from "./code";
import { LEAVING, post, untilLeft } from "./form";
import { SignInLayout } from "./layout";
import { WaysProvider } from "./steps";
import { CreateAccount, ForgotPassword, ResetPassword, SignIn } from "./sign-in";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }) }));

/** The page as our server sends it, before any of our code runs. */
const page = (form: () => React.ReactNode) => renderToStaticMarkup(h(QueryClientProvider, { client: new QueryClient() }, h(SignInLayout, null, h(form))));

describe("the pages somebody signs in on", () => {
  it.each([
    ["signing in", SignIn, ["identifier username webauthn", "password current-password"]],
    ["a new account", CreateAccount, ["email email", "username username", "password new-password"]],
    ["a forgotten password", ForgotPassword, ["email email"]],
    ["a new password", ResetPassword, ["password new-password"]],
  ] as const)("have the form of %s in what the server sends, for a slow line, each field with its name and what fills it in", (_, form, fields) => {
    const html = page(form);
    const inputs = [...html.matchAll(/<input[^>]*>/g)].map(([tag]) => tag);
    const of = (tag: string, name: string) => new RegExp(` ${name}="([^"]*)"`, "i").exec(tag)?.[1];
    expect(inputs.map((tag) => `${of(tag, "name")} ${of(tag, "autocomplete")}`)).toEqual(fields);
    for (const tag of inputs) expect(html).toContain(`<label for="${of(tag, "id")}"`);
    // Sent before our code runs, a password would be in the address: so not by GET, and the button waits.
    expect(html).toMatch(/<form[^>]* method="post"/i);
    expect(/<button[^>]*type="submit"[^>]*>/.exec(html)![0]).toContain("disabled");
  });

  it("show the buttons first where the server has Google's keys, and the fields alone where it doesn't", () => {
    const seen = (google: boolean) => {
      const html = page(() => h(WaysProvider, { value: { google, code: false, passkeys: null } }, h(SignIn)));
      return { google: html.includes("Continue with Google"), fields: !/data-step="fields" hidden/.test(html), inPage: html.includes('name="password"') };
    };
    for (const form of [SignIn, CreateAccount, ForgotPassword, ResetPassword]) expect(page(form)).not.toMatch(/google|<script/i);
    expect(seen(false)).toEqual({ google: false, fields: true, inPage: true });
    expect(seen(true)).toEqual({ google: true, fields: false, inPage: true });
  });

  it("offer a code by email below the password, and only where the server can send mail", () => {
    const html = (code: boolean) => page(() => h(WaysProvider, { value: { google: false, code, passkeys: null } }, h(SignIn)));
    expect(html(true).indexOf("Email me a sign-in code instead")).toBeGreaterThan(html(true).indexOf('name="password"'));
    expect(html(false)).not.toContain("sign-in code");
  });

  it("get to the form before the picture, which isn't fetched with the page", () => {
    const html = page(SignIn);
    expect(html.indexOf("<form")).toBeLessThan(html.indexOf('class="sign-in-picture'));
    // Nor its line without it, nor before it's known that the place has no warning.
    expect(html).toContain('data-storm="wait"');
    expect(html).not.toContain("Culbertson");
    expect(html).not.toMatch(/<img[^>]*storm/);
  });

  it("keep a button busy until the page has been left, and free it should that never come", () => {
    vi.useFakeTimers();
    const free = vi.fn();
    untilLeft(free)(undefined);
    expect(free).toHaveBeenCalledTimes(1);
    untilLeft(free)(LEAVING);
    vi.advanceTimersByTime(10_000);
    expect(free).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(free).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("know for ten minutes who asked for a code, in our app also once it was ended, and in a browser only in that tab", () => {
    const store = () => {
      const m = new Map<string, string>();
      return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
    };
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      for (const app of [true, false]) {
        const [tab, kept] = [store(), store()];
        vi.stubGlobal("window", app ? { Capacitor: { isNativePlatform: () => true } } : {});
        vi.stubGlobal("sessionStorage", tab);
        vi.stubGlobal("localStorage", kept);
        keepWho("kim@example.com");
        expect([tab.m.size, kept.m.size]).toEqual(app ? [0, 1] : [1, 0]);
        // Ended, and started anew.
        vi.stubGlobal("sessionStorage", store());
        expect(codeFor()).toBe(app ? "kim@example.com" : null);
        vi.stubGlobal("sessionStorage", tab);
        vi.setSystemTime(Date.now() + 9 * 60_000);
        expect(codeFor()).toBe("kim@example.com");
        vi.setSystemTime(Date.now() + 60_000);
        expect(codeFor()).toBeNull();
        // Nor does it lie there any longer.
        expect([tab.m.size, kept.m.size]).toEqual([0, 0]);
      }
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("say with everything they send which language they're in", async () => {
    const sent = vi.fn<typeof fetch>(async () => Response.json({}));
    vi.stubGlobal("fetch", sent);
    await post("/api/auth/reset", { token: "t" });
    vi.unstubAllGlobals();
    expect(JSON.parse(sent.mock.calls[0]![1]!.body as string)).toEqual({ token: "t", lang: "en" });
  });
});
