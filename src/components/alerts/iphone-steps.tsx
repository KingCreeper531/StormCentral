"use client";

import { Fragment } from "react";
import { shareIsInMenu } from "@/lib/push/device";
import { useT } from "@/lib/i18n/use-t";

const FRAME = "h-[72px] w-[104px] shrink-0 rounded-[var(--radius-control)] border border-line bg-surface-2 text-ink-2";
const LINE = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Apple's Share sign: a box with an arrow out of it. 16 units wide, around 0, 0. */
const Share = () => (
  <g {...LINE}>
    <path d="M-3.5 -2.5H-7V9H7V-2.5H3.5" />
    <path d="M0 4V-9M-3.5 -5.5L0 -9L3.5 -5.5" />
  </g>
);

function ShareDrawing({ menu }: { menu: boolean }) {
  return (
    <svg viewBox="0 0 104 72" className={FRAME} aria-hidden>
      <rect x="8" y="46" width="88" height="18" rx="9" fill="none" stroke="currentColor" strokeOpacity=".4" strokeWidth="1.5" />
      <rect x="20" y="53" width={menu ? 46 : 64} height="4" rx="2" fill="currentColor" fillOpacity=".3" />
      {menu && [79, 84, 89].map((x) => <circle key={x} cx={x} cy="55" r="1.8" className="fill-accent" />)}
      <g transform={menu ? "translate(84 24)" : "translate(52 24)"} className="text-accent">
        <Share />
      </g>
      {menu && <path d="M84 47V40" className="stroke-accent" strokeWidth="2" strokeLinecap="round" />}
    </svg>
  );
}

const AddDrawing = () => (
  <svg viewBox="0 0 104 72" className={FRAME} aria-hidden>
    {[14, 58].map((y) => (
      <rect key={y} x="12" y={y - 2} width="50" height="4" rx="2" fill="currentColor" fillOpacity=".3" />
    ))}
    <rect x="6" y="24" width="92" height="24" rx="6" className="fill-accent" fillOpacity=".16" />
    <rect x="12" y="34" width="54" height="4" rx="2" className="fill-accent" />
    <g transform="translate(84 36)" className="text-accent" {...LINE}>
      <rect x="-7" y="-7" width="14" height="14" rx="3" />
      <path d="M0 -3.5V3.5M-3.5 0H3.5" />
    </g>
  </svg>
);

const OpenDrawing = () => (
  <svg viewBox="0 0 104 72" className={FRAME} aria-hidden>
    {[14, 40, 66].flatMap((x) => [10, 40].map((y) => (x === 40 && y === 10 ? null : <rect key={`${x} ${y}`} x={x} y={y} width="22" height="22" rx="6" fill="currentColor" fillOpacity=".22" />)))}
    <rect x="40" y="10" width="22" height="22" rx="6" className="fill-accent" />
    <path d="M53 13L46 22.5H50.5L49 29L56 19.5H51.5Z" className="fill-canvas" />
    <circle cx="51" cy="21" r="16" fill="none" className="stroke-accent" strokeWidth="1.5" strokeDasharray="3 3" />
  </svg>
);

/** The way to warnings on an iPhone: Apple allows them only to sites on the Home Screen. */
export function IphoneSteps() {
  const t = useT();
  const menu = shareIsInMenu(navigator.userAgent);
  const steps = [
    [<ShareDrawing key="1" menu={menu} />, menu ? t("Tap ••• beside the address, then Share.") : t("Tap the Share button at the edge of the screen.")],
    [<AddDrawing key="2" />, menu ? t("Scroll down to Add to Home Screen. Leave Open as Web App on, and tap Add.") : t("Scroll down to Add to Home Screen, and tap Add.")],
    [<OpenDrawing key="3" />, t("Open Storm Central from your Home Screen, and press Warn me.")],
  ] as const;
  return (
    <>
      <p>{t("An iPhone only allows this for sites on the Home Screen:")}</p>
      <ol className="mt-3 space-y-3">
        {steps.map(([drawing, text], i) => (
          <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Fragment>{drawing}</Fragment>
            <span className="min-w-0 flex-1 basis-32 text-[0.875rem] leading-5 text-ink">
              <span className="font-semibold">{i + 1}.</span> {text}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3">{t("It starts out empty there: choose your place again, or sign in if your settings are synced.")}</p>
    </>
  );
}
