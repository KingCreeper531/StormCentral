"use client";

import { RedBar } from "../shell/red-bar";
import { ProfessionalWorkspace } from "./professional-workspace";

/** The workspace, under the place's red warning: its panels are the forecaster's own, and that isn't among them. Screen readers hear of it from the app shell. */
export function ProfessionalPage() {
  return (
    <>
      <RedBar told />
      <div className="absolute top-[var(--red-h,0px)] right-[env(safe-area-inset-right)] bottom-0 left-[var(--safe-l)] md:bottom-[env(safe-area-inset-bottom)]">
        <ProfessionalWorkspace />
      </div>
    </>
  );
}
