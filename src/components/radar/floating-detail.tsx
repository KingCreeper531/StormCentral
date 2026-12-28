"use client";

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { FLOATING_DETAIL } from "./on-demand";
import { MAP_OVERLAY } from "../map/layers/mark-dom";

const appear = {
  initial: { opacity: 0, y: -4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: { duration: 0.18, ease: "easeOut" },
} as const;

/** The card of what's selected, on the map of a large screen: one fades out before the next one comes. Less for people who asked their device for that. */
export function FadingDetail({ id, children }: { id: string | null; children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        {id && (
          <motion.div key={id} {...appear} {...MAP_OVERLAY} className={FLOATING_DETAIL}>
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
