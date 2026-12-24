import { describe, expect, it } from "vitest";
import { changeWithNeeds, type Need } from "./needs";

interface Settings {
  sound: boolean;
  volume: number;
  color: string;
}
const NEEDS: Need<Settings>[] = [{ id: "sound", isOn: (s) => s.sound, isMet: (s) => s.volume > 0, turnOn: { volume: 5 } }];
const OFF: Settings = { sound: false, volume: 0, color: "red" };

describe("changeWithNeeds", () => {
  it("turns on what a setting needs, and gives it back when the setting goes off", () => {
    const on = changeWithNeeds(OFF, { sound: true }, NEEDS);
    expect(on.settings).toEqual({ sound: true, volume: 5, color: "red" });
    const off = changeWithNeeds(on.settings, { sound: false }, NEEDS, on.lent);
    expect(off).toEqual({ settings: OFF, lent: {} });
  });

  it("leaves alone what is there already, before and after", () => {
    const on = changeWithNeeds({ ...OFF, volume: 2 }, { sound: true }, NEEDS);
    expect(on).toEqual({ settings: { sound: true, volume: 2, color: "red" }, lent: {} });
    expect(changeWithNeeds(on.settings, { sound: false }, NEEDS, on.lent).settings.volume).toBe(2);
  });

  it("keeps what the person chose in between", () => {
    const on = changeWithNeeds(OFF, { sound: true }, NEEDS);
    const louder = changeWithNeeds(on.settings, { volume: 8 }, NEEDS, on.lent);
    expect(changeWithNeeds(louder.settings, { sound: false }, NEEDS, louder.lent).settings.volume).toBe(8);
  });

  it("lets the person turn down what a setting needs while it stays on", () => {
    const on = changeWithNeeds(OFF, { sound: true }, NEEDS);
    const quiet = changeWithNeeds(on.settings, { volume: 0 }, NEEDS, on.lent);
    expect(quiet.settings).toEqual({ sound: true, volume: 0, color: "red" });
  });

  it("does nothing for changes to other settings", () => {
    expect(changeWithNeeds(OFF, { color: "blue" }, NEEDS)).toEqual({ settings: { ...OFF, color: "blue" }, lent: {} });
  });
});
