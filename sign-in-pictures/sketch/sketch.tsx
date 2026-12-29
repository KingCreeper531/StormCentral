"use client";
// A drawing for the pictures only. Nothing here sends anything.
import { Check, Eye, EyeOff, X as XIcon, CircleAlert, MailCheck, ChevronLeft } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Screen = "in" | "up" | "name" | "forgot" | "sent" | "reset" | "join";
const ES: Record<string, string> = {
  "Sign in": "Iniciar sesión", "Create an account": "Crear una cuenta", "Create account": "Crear cuenta", "Continue with Google": "Continuar con Google", "Continue with Apple": "Continuar con Apple", or: "o",
  "Username or email": "Usuario o correo electrónico", Password: "Contraseña", "Forgot password?": "¿La olvidaste?", Show: "Mostrar", Hide: "Ocultar", Email: "Correo electrónico", Username: "Nombre de usuario",
  "At least 10 characters": "Al menos 10 caracteres", "Letters, numbers and _": "Letras, números y _", "No account yet?": "¿Aún no tienes cuenta?", "Already have an account?": "¿Ya tienes una cuenta?",
  "For sending weather reports, confirming other people's, and the same settings on every device.": "Para enviar reportes del tiempo, confirmar los de otras personas y tener los mismos ajustes en todos tus dispositivos.",
  "Warnings, radar and the forecast work without an account.": "Los avisos, el radar y el pronóstico funcionan sin cuenta.",
  "Choose your username": "Elige tu nombre de usuario", "Google confirmed {e}. We got that address from Google, not your name or photo.": "Google confirmó {e}. Recibimos de Google esa dirección, no tu nombre ni tu foto.",
  "This is the name others see on your reports.": "Es el nombre que los demás ven en tus reportes.", "Reset your password": "Restablecer tu contraseña", "Enter your account's email and we'll send you a link to choose a new one.": "Escribe el correo de tu cuenta y te enviaremos un enlace para elegir una nueva.",
  "Send reset link": "Enviar enlace", "Remembered it?": "¿La recordaste?", "Check your email": "Revisa tu correo", "If an account uses {e}, a link is on its way. It works once, for 30 minutes. Look in your spam folder too.": "Si una cuenta usa {e}, el enlace va en camino. Funciona una vez, durante 30 minutos. Mira también en el correo no deseado.",
  "Use another email": "Usar otro correo", "Choose a new password": "Elige una nueva contraseña", "You'll be signed in here and signed out on your other devices.": "Iniciarás sesión aquí y se cerrará la sesión en tus otros dispositivos.", "New password": "Nueva contraseña", "Save new password": "Guardar contraseña",
  "Storm near Culbertson, Nebraska, May 17, 2019": "Tormenta cerca de Culbertson, Nebraska, 17 de mayo de 2019", "This email has an account already": "Este correo ya tiene una cuenta", "Somebody made an account with {e} before. If it was you, enter its password once, and from then on Google opens it. Don't know it? Set a new one by email.": "Alguien creó antes una cuenta con {e}. Si fuiste tú, escribe su contraseña una vez y desde entonces Google la abrirá. ¿No la sabes? Elige una nueva por correo.",
  "Join and sign in": "Unir e iniciar sesión", "Password of that account": "Contraseña de esa cuenta", "Without an account": "Sin cuenta", "With an account": "Con cuenta", "Warnings for your place": "Avisos para tu lugar", "Radar and the forecast": "Radar y pronóstico", "Every mode, map and setting": "Todos los modos, mapas y ajustes", "Reading other people's reports": "Leer los reportes de otras personas",
  "Send weather reports, with a photo": "Enviar reportes del tiempo, con foto", "Confirm what others report": "Confirmar lo que otros reportan", "See storm chasers on the radar": "Ver cazadores de tormentas en el radar", "The same settings on every device": "Los mismos ajustes en todos tus dispositivos", "The username or password isn't right.": "El usuario o la contraseña no son correctos.", "That username is taken.": "Ese nombre ya está en uso.", "Use a different Google account": "Usar otra cuenta de Google", Close: "Cerrar",
};
const MAIL = "jamie@example.com";

function useX() {
  const q = useSearchParams();
  const es = q.get("lang") === "es";
  const t = (s: string) => ((es && ES[s]) || s).replace("{e}", MAIL);
  return { t, es, look: q.get("look") ?? "a", screen: (q.get("s") ?? "in") as Screen, keys: q.get("keys") !== "0", err: q.get("err") === "1", fill: q.get("fill") === "1", big: q.get("big") === "1", shown: q.get("shown") === "1", dark: q.get("theme") !== "light" };
}
type X = ReturnType<typeof useX>;

const G = () => (
  <svg viewBox="0 0 48 48" aria-hidden className="size-5 shrink-0"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
);
const A = () => <svg viewBox="0 0 24 24" fill="#000" aria-hidden className="-mt-0.5 size-[1.1875rem] shrink-0"><path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>;

const PROV = "flex min-h-11 w-full items-center justify-center gap-2.5 rounded-[var(--radius-control)] bg-white px-3 py-1";
function Providers({ x }: { x: X }) {
  if (!x.keys) return null;
  return (
    <>
      <div className="space-y-2.5">
        <button type="button" className={cn(PROV, "border border-[#747775] text-[1rem] leading-5 text-[#1f1f1f]")} style={{ fontFamily: "GS" }}><G />{x.t("Continue with Google")}</button>
        <button type="button" className={cn(PROV, "border border-black text-[1.1875rem] leading-6 font-medium text-black")} style={{ fontFamily: "-apple-system, Inter, Helvetica, Arial, sans-serif" }}><A />{x.t("Continue with Apple")}</button>
      </div>
      <div className="my-5 flex items-center gap-3 text-[0.8125rem] text-ink-2"><span className="h-px flex-1 bg-line-strong" />{x.t("or")}<span className="h-px flex-1 bg-line-strong" /></div>
    </>
  );
}
const INP = "h-11 w-full rounded-[var(--radius-control)] border bg-surface-2 px-3 text-base text-ink outline-none md:text-[0.9375rem]";
function F({ x, label, value, hint, error, pw, right, focus }: { x: X; label: string; value?: string; hint?: string; error?: string; pw?: boolean; right?: React.ReactNode; focus?: boolean }) {
  const [show] = useState(x.shown);
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3"><label className="text-sm font-medium text-ink">{x.t(label)}</label>{right}</div>
      <div className="relative">
        <input data-focus={focus || undefined} type={pw && !show ? "password" : "text"} defaultValue={value} className={cn(INP, error ? "border-nogo" :  "border-line-strong", pw && "pr-12")} />
        {pw && <button type="button" aria-label={x.t(show ? "Hide" : "Show")} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-ink-2">{show ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}</button>}
      </div>
      {error ? <p className="mt-1.5 flex items-start gap-1.5 text-[0.84375rem] leading-[1.1875rem] text-ink"><CircleAlert className="mt-0.5 size-4 shrink-0 text-nogo" />{x.t(error)}</p> : hint && <p className="note mt-1.5">{x.t(hint)}</p>}
    </div>
  );
}
const Go = ({ children }: { children: React.ReactNode }) => <button type="button" data-go className="flex min-h-11 w-full items-center justify-center rounded-[var(--radius-control)] bg-ink px-3 py-1.5 text-[0.9375rem] font-semibold text-[var(--go-ink)]">{children}</button>;
const L = ({ children, className }: { children: React.ReactNode; className?: string }) => <a className={cn("font-semibold text-accent", className)}>{children}</a>;
const FOOT = "mt-5 text-sm text-ink-2";

const TITLE: Record<Screen, string> = { in: "Sign in", up: "Create an account", name: "Choose your username", forgot: "Reset your password", sent: "Check your email", reset: "Choose a new password", join: "This email has an account already" };
const LEAD: Partial<Record<Screen, string>> = {
  name: "Google confirmed {e}. We got that address from Google, not your name or photo.",
  forgot: "Enter your account's email and we'll send you a link to choose a new one.",
  sent: "If an account uses {e}, a link is on its way. It works once, for 30 minutes. Look in your spam folder too.",
  reset: "You'll be signed in here and signed out on your other devices.",
  join: "Somebody made an account with {e} before. If it was you, enter its password once, and from then on Google opens it. Don't know it? Set a new one by email.",
};
function Form({ x, why }: { x: X; why?: boolean }) {
  const { t, screen: s, err, fill } = x;
  const lead = LEAD[s];
  const forgot = <L className="text-sm">{t("Forgot password?")}</L>;
  return (
    <div>
      {s === "sent" && <MailCheck className="mb-3 size-6 text-ink-2" strokeWidth={1.75} />}
      <h1 className="text-[1.625rem] leading-8 font-[680] tracking-[-0.02em] text-balance text-ink">{t(TITLE[s])}</h1>
      {(lead || why) && <p className="mt-2 text-[0.9375rem] leading-[1.375rem] text-ink-2 [overflow-wrap:anywhere]">{t(lead ?? "For sending weather reports, confirming other people's, and the same settings on every device.")}</p>}
      {!lead && !why && <p className="mt-2 text-[0.9375rem] leading-[1.375rem] text-ink-2 lg:hidden">{t("Warnings, radar and the forecast work without an account.")}</p>}
      {!lead && why && <p className="mt-2 text-[0.9375rem] leading-[1.375rem] font-medium text-ink">{t("Warnings, radar and the forecast work without an account.")}</p>}
      <div className="mt-5">
        {(s === "in" || s === "up") && <Providers x={x} />}
        <div className="space-y-4">
          {s === "in" && <><F x={x} label="Username or email" value={fill || err ? "jamie" : ""} focus={!err && !fill} /><F x={x} pw label="Password" value={fill || err ? "tall-grass-42" : ""} right={forgot} error={err ? "The username or password isn't right." : undefined} /><Go>{t("Sign in")}</Go></>}
          {s === "up" && <><F x={x} label="Email" value={err ? MAIL : ""} focus={!err} /><F x={x} label="Username" value={err ? "stormy" : ""} hint="This is the name others see on your reports." error={err ? "That username is taken." : undefined} /><F x={x} pw label="Password" value={err ? "tall-grass-42" : ""} hint="At least 10 characters" /><Go>{t("Create account")}</Go></>}
          {s === "name" && <><F x={x} label="Username" value="jamie_ok" focus hint="This is the name others see on your reports." /><Go>{t("Create account")}</Go></>}
          {s === "forgot" && <><F x={x} label="Email" focus /><Go>{t("Send reset link")}</Go></>}
          {s === "reset" && <><F x={x} pw label="New password" focus hint="At least 10 characters" /><Go>{t("Save new password")}</Go></>}
          {s === "join" && <><F x={x} pw label="Password of that account" focus right={forgot} /><Go>{t("Join and sign in")}</Go></>}
        </div>
      </div>
      <p className={FOOT}>
        {s === "in" && <>{t("No account yet?")} <L>{t("Create an account")}</L></>}
        {s === "up" && <>{t("Already have an account?")} <L>{t("Sign in")}</L></>}
        {(s === "name" || s === "join") && <L>{t("Use a different Google account")}</L>}
        {s === "forgot" && <>{t("Remembered it?")} <L>{t("Sign in")}</L></>}
        {s === "sent" && <L>{t("Use another email")}</L>}
      </p>
    </div>
  );
}

const Credit = ({ x }: { x: X }) => (
  <p className="absolute right-0 bottom-0 left-0 flex flex-wrap justify-between gap-x-4 bg-[var(--overlay-bg)] px-3 py-1.5 text-[0.75rem] leading-4 text-ink-2"><span className="text-ink">{x.t("Storm near Culbertson, Nebraska, May 17, 2019")}</span><span>© OpenStreetMap, CARTO</span></p>
);
const pic = (x: X) => `/broadcast/storm-${x.dark ? "dark" : "light"}.webp`;

/** A: like Radar. The form in the storm column, a real storm beside it. */
function LookA({ x }: { x: X }) {
  return (
    <div className="md:flex md:min-h-[calc(100dvh-var(--topbar-h))]">
      <div className="on-frame md:w-[440px] md:shrink-0 max-md:min-h-[calc(100dvh-var(--topbar-h))] [--go-ink:var(--color-frame)]">
        <div data-strip className={cn("relative h-[112px]", x.screen === "up" && "hidden", " overflow-hidden md:hidden [@media(max-height:600px)]:hidden")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={pic(x)} alt="" className="absolute top-[-38px] left-[-120px] w-[640px] max-w-none" />
          <p className="absolute bottom-0 left-0 bg-[var(--overlay-bg)] px-2 py-0.5 text-[0.6875rem] leading-4" style={{ color: x.dark ? "#ececed" : "#111316" }}>{x.t("Storm near Culbertson, Nebraska, May 17, 2019")}</p>
        </div>
        <div className="px-4 pt-6 pb-10 md:px-10 md:pt-12"><Form x={x} why /></div>
      </div>
      <div className="relative flex-1 overflow-hidden max-md:hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={pic(x)} alt="" className="absolute inset-0 size-full object-cover object-[42%_0]" />
        <Credit x={x} />
      </div>
    </div>
  );
}

/** B: a page of words. What needs an account, and what doesn't, side by side. */
function LookB({ x }: { x: X }) {
  const { t, screen: s } = x;
  const both = s === "in" || s === "up";
  const list = (title: string, rows: string[], yes: boolean) => (
    <div>
      <h2 className="border-b border-line-strong pb-2 text-[0.9375rem] font-semibold text-ink">{t(title)}</h2>
      <ul className="divide-y divide-line">{rows.map((r) => <li key={r} className="flex items-start gap-2.5 py-2.5 text-[0.9375rem] leading-[1.3125rem] text-ink-2"><Check className={cn("mt-0.5 size-4 shrink-0", yes ? "text-accent" : "text-ink-3")} />{t(r)}</li>)}</ul>
    </div>
  );
  return (
    <div className="mx-auto max-w-[1040px] px-4 pt-7 pb-10 [--go-ink:var(--color-canvas)] md:px-8 md:pt-14 lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-20">
      <Form x={x} />
      {both && (
        <div className="grid gap-7 border-line max-lg:mt-9 max-lg:border-t max-lg:pt-7 sm:grid-cols-2 lg:grid-cols-1 lg:content-start lg:gap-9 lg:border-l lg:pl-20">
          {list("Without an account", ["Warnings for your place", "Radar and the forecast", "Reading other people's reports"], false)}
          {list("With an account", ["Send weather reports, with a photo", "Confirm what others report", "See storm chasers on the radar", "The same settings on every device"], true)}
        </div>
      )}
    </div>
  );
}

/** C: comes over the page somebody is on, which stays in view beside it. */
function LookC({ x }: { x: X }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/sketch/back-${x.dark ? "dark" : "light"}-pc.png`} alt="" className="fixed inset-0 z-50 size-full object-cover object-left-top max-md:hidden" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/sketch/back-${x.dark ? "dark" : "light"}-ph.png`} alt="" className="fixed inset-x-0 top-0 z-50 w-full md:hidden" />
      <div className="fixed inset-0 z-50 bg-black/45" />
      <div data-panel className="fixed z-50 overflow-y-auto border-line-strong bg-surface-1 [--go-ink:var(--color-canvas)] max-md:inset-x-0 max-md:top-[88px] max-md:bottom-0 max-md:rounded-t-[14px] max-md:border-t md:inset-y-0 md:right-0 md:w-[440px] md:border-l">
        <div className="flex items-center justify-between py-2 pr-2 pl-4 md:pl-8">
          {x.screen === "in" || x.screen === "up" ? <span /> : <span className="flex items-center gap-1 text-sm font-semibold text-accent"><ChevronLeft className="size-4" />{x.t("Sign in")}</span>}
          <button type="button" aria-label={x.t("Close")} className="grid size-11 place-items-center text-ink-2"><XIcon className="size-5" /></button>
        </div>
        <div className="px-4 pb-10 md:px-8"><Form x={x} why /></div>
      </div>
    </>
  );
}

export function Sketch() {
  const x = useX();
  useEffect(() => { document.querySelector<HTMLInputElement>("[data-focus]")?.focus({ preventScroll: true }); }, []);
  return (
    <div className={x.dark ? "" : ""}>
      <style>{`@font-face{font-family:GS;src:url(/sketch/gs.woff2)} html:has([data-strip]) main,html:has(.sk) main{padding:var(--topbar-h) 0 var(--tabbar-h)!important}`}</style>
      <div className="sk">{x.look === "a" ? <LookA x={x} /> : x.look === "b" ? <LookB x={x} /> : <LookC x={x} />}</div>
    </div>
  );
}
