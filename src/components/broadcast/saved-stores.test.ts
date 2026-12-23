import { beforeEach, describe, expect, it, vi } from "vitest";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { savedStores } from "./saved-stores";

/** What one browser keeps for all of its windows. */
const disk = new Map<string, string>();
const storage = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) };
/** One window's copy of the settings. */
function open() {
  const store = (name: string) => create<{ layout: string }>()(persist(() => ({ layout: "2x2" }), { name, storage: createJSONStorage(() => storage) }));
  const pro = store("pro");
  const broadcast = store("broadcast");
  return { pro, broadcast, saved: savedStores({ pro, broadcast }) };
}

const told = () => new Promise((r) => setTimeout(r));

beforeEach(() => disk.clear());

describe("the settings in two windows", () => {
  it("keep the panels as they were changed in the picture's window when that one opens again", async () => {
    const desk = open();
    const picture = open();
    picture.saved.listen(["pro"], (key) => desk.saved.read(key));
    picture.pro.setState({ layout: "1x2" });
    await told();
    // Another picture opens: the controls write down what they have.
    desk.saved.keep();
    expect(open().pro.getState().layout).toBe("1x2");
    expect(desk.pro.getState().layout).toBe("1x2");
  });

  it("don't tell each other forever", async () => {
    const desk = open();
    const picture = open();
    const toDesk = vi.fn((key: string) => desk.saved.read(key));
    const toPicture = vi.fn((key: string) => picture.saved.read(key));
    picture.saved.listen(["pro"], toDesk);
    desk.saved.listen(["pro", "broadcast"], toPicture);
    picture.pro.setState({ layout: "1x2" });
    await told();
    expect(toDesk).toHaveBeenCalledTimes(1);
    expect(toPicture).not.toHaveBeenCalled();
    desk.broadcast.setState({ layout: "3x3" });
    await told();
    expect(picture.broadcast.getState().layout).toBe("3x3");
    expect(toDesk).toHaveBeenCalledTimes(1);
  });

  it("only read what they know", () => {
    const desk = open();
    expect(() => desk.saved.read("constructor")).not.toThrow();
  });
});
