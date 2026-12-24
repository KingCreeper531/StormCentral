"use client";

import { MotionConfig } from "motion/react";
import { SevereMode } from "./severe-mode";

/** Radar. Its sheet and cards move with the motion library, less for people who asked their device for that. */
export function Severe() {
  return (
    <MotionConfig reducedMotion="user">
      <SevereMode />
    </MotionConfig>
  );
}
