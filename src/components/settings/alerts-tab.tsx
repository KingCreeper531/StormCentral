"use client";

import { AlertsSettings } from "../alerts/alerts-settings";
import { WidgetPanel } from "./widget-panel";

export function AlertsTab() {
  return (
    <>
      <AlertsSettings inside />
      <WidgetPanel />
    </>
  );
}
