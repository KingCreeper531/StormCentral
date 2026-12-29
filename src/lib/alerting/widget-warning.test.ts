import { expect, it } from "vitest";
import { readAlerts } from "../alerts";
import { widgetSnapshot } from "./widget";
import "../i18n/all";
import file from "./widget-checks.json";

const now = Date.parse("2026-05-20T21:00:00Z");
const place = { id: "home", name: "Norman, OK", lat: 35.22, lon: -97.44 };

it.each(file.cases)("the widget says $name", ({ listed, says, es }) => {
  const { alerts } = readAlerts(listed.map((properties) => ({ type: "Feature", geometry: null, properties })), now);
  const { alert } = widgetSnapshot(place, "F", null, alerts, now, null, es ? "es" : "en");
  // What Android leaves to the page isn't in the file.
  if (!says) return;
  const ms = (time: string | undefined) => (time ? Date.parse(time) : null);
  expect(alert).toMatchObject({ event: says.event, zone: says.zone });
  expect(!!alert!.vague).toBe("vague" in says);
  // Ranked and numbered as Android does, or neither could tell whose is the graver.
  expect([alert!.urgency, alert!.rank, alert!.id]).toEqual([says.urgency, says.rank, says.id]);
  const times = (a: { until?: string; open?: string; from?: string }) => [ms(a.until), ms(a.open), ms(a.from)];
  expect(times(alert!)).toEqual(times(says));
});
