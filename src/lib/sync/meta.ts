"use client";

import { META_KEY, type Meta, readMeta } from "./on";

export function writeMeta(patch: Partial<Meta>) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify({ ...readMeta(), ...patch }));
  } catch {
    /* storage full or blocked: syncing still works this session */
  }
}
