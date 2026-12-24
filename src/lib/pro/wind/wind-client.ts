"use client";
/** Main-thread side of the wind inside a storm: its worker (wind.worker.ts). */
import { keepingWorker, type KeptVolume } from "../keeping-worker";
import type { StormWind, WindJob, WindMade, WindRequest, WindShells } from "./storm-wind";

const ask = keepingWorker<WindJob, WindMade>(() => new Worker(new URL("./wind.worker.ts", import.meta.url)), "The wind");

/** The wind from two radars' volumes; null when both see too little of the storm. */
export async function windOffThread(volumes: readonly KeptVolume[], request: WindRequest): Promise<StormWind | null> {
  return ((await ask(volumes, { solve: request })) as { wind: StormWind | null }).wind;
}

/** A wind's shells, for air that rises or sinks at `ms` m/s or more. */
export async function windShellsOffThread(wind: StormWind, ms: number): Promise<WindShells> {
  return ((await ask([], { wind, ms })) as { shells: WindShells }).shells;
}
