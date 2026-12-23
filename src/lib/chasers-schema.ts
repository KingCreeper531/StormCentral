/** What the server checks a chaser's position with (chasers.ts has the rest, for the app too). */
import { z } from "zod";
import { MAX_ACCURACY_M } from "./chasers";

const nullableNumber = (min: number, max: number) => z.number().finite().min(min).max(max).nullable();

/** PUT /api/chasers: my current position and when sharing ends. */
export const positionSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
  /** Degrees clockwise from north; null when standing still or unknown. */
  heading: nullableNumber(0, 360),
  speedKmh: nullableNumber(0, 400),
  accuracyM: nullableNumber(0, MAX_ACCURACY_M),
  /** When sharing turns itself off (epoch ms), capped at 12 hours from now by the server. */
  until: z.number().int().positive(),
  /** The chaser's YouTube live stream, as they typed it (parseStream checks it). */
  stream: z.string().trim().max(200).nullish(),
});
export type PositionInput = z.infer<typeof positionSchema>;
