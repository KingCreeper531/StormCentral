import { createStore } from "zustand/vanilla";
import { describe, expect, it, vi } from "vitest";
import { airWorkspace, connectProLink, HIDDEN_POPOUT_TIMEOUT_MS, popoutUrl, POPOUT_TIMEOUT_MS, workspaceId, type LinkOptions, type ToolPoints } from "./link";
import { createProSync } from "./sync";

/** BroadcastChannel stand-in: delivers to every other channel of the same name, synchronously. */
function hub() {
  const open = new Set<{ name: string; onmessage: ((e: MessageEvent) => void) | null }>();
  return (name: string) => {
    const ch = {
      name,
      onmessage: null as ((e: MessageEvent) => void) | null,
      postMessage(data: unknown) {
        for (const other of open) if (other !== ch && other.name === name) other.onmessage?.({ data } as MessageEvent);
      },
      close() {
        open.delete(ch);
      },
    };
    open.add(ch);
    return ch;
  };
}

function windowOf(role: LinkOptions["role"], channel: LinkOptions["channel"], key?: string, clock = { t: 0 }, workspace = "w1") {
  const sync = createProSync();
  const store = createStore<Record<string, unknown>>()(() => ({ panes: ["ref"], tool: "inspect", layoutOnlyHere: 1 }));
  let tools: ToolPoints = { soundingAt: { lat: 35, lon: -97 }, xsect: null, selectedAlert: null, selectedCell: null };
  const popouts: string[][] = [];
  const recalled = vi.fn();
  const basis: boolean[] = [];
  const link = connectProLink({
    role,
    workspace,
    key,
    sync,
    store: { getState: store.getState, setState: (p) => store.setState(p), subscribe: store.subscribe, fields: ["panes", "tool"] },
    tools: { get: () => tools, set: (p) => (tools = { ...tools, ...p }) },
    onPopouts: (keys) => popouts.push([...keys].sort()),
    onRecall: recalled,
    onBasis: (b) => basis.push(b),
    channel,
    now: () => clock.t,
  });
  return { sync, store, link, popouts, recalled, basis, tools: () => tools };
}

describe("Pro link between windows", () => {
  it("brings a new pop-out up to date and keeps both in step, without echoes", () => {
    const channel = hub();
    const ws = windowOf("workspace", channel);
    ws.sync.setState({ timeline: [1, 2, 3], index: 2 });
    ws.store.setState({ tool: "sounding" });
    const pop = windowOf("popout", channel, "p2");
    // The hello got the workspace's state.
    expect(pop.sync.getState().timeline).toEqual([1, 2, 3]);
    expect(pop.sync.getState().index).toBe(2);
    expect(pop.store.getState().tool).toBe("sounding");
    expect(pop.store.getState().layoutOnlyHere).toBe(1);

    // The pop-out pans: the workspace follows, tagged with the pane that moved.
    const posted = vi.spyOn(pop.link, "sendTools");
    pop.sync.setState({ camera: { lng: -90, lat: 40, zoom: 7, source: "p2" } });
    expect(ws.sync.getState().camera).toMatchObject({ lng: -90, source: "p2" });
    // The loop steps in the workspace: the pop-out follows.
    ws.sync.setState({ index: 0, playing: false });
    expect(pop.sync.getState()).toMatchObject({ index: 0, playing: false });
    // Only the workspace sets the timeline.
    pop.sync.setState({ timeline: [9] } as never);
    expect(ws.sync.getState().timeline).toEqual([1, 2, 3]);
    // Store and tools both ways.
    pop.store.setState({ panes: ["vel"] });
    expect(ws.store.getState().panes).toEqual(["vel"]);
    ws.link.sendTools({ selectedAlert: "a1" });
    expect(pop.tools().selectedAlert).toBe("a1");
    expect(posted).not.toHaveBeenCalled();
  });

  it("knows which panels are popped out, and calls them back", () => {
    const channel = hub();
    const clock = { t: 0 };
    const ws = windowOf("workspace", channel, undefined, clock);
    const pop = windowOf("popout", channel, "panel", clock);
    expect(ws.popouts.at(-1)).toEqual(["panel"]);
    ws.link.recall("panel");
    expect(pop.recalled).toHaveBeenCalledOnce();
    expect(ws.popouts.at(-1)).toEqual([]);
    pop.link.close();
    // A window that's asked for but never opens is let go after the timeout.
    ws.link.expect("p9");
    expect(ws.popouts.at(-1)).toEqual(["p9"]);
  });

  it("forgets a pop-out that stops answering", () => {
    vi.useFakeTimers();
    try {
      const base = hub();
      let muted = false;
      // The pop-out's window goes to sleep (or crashes) without saying goodbye: its messages stop.
      const channel: LinkOptions["channel"] = (name) => {
        const ch = base(name);
        const post = ch.postMessage.bind(ch);
        ch.postMessage = (data: unknown) => {
          if (!muted || (data as { t?: string }).t !== "here") post(data);
        };
        return ch;
      };
      const clock = { t: 0 };
      const ws = windowOf("workspace", channel, undefined, clock);
      windowOf("popout", channel, "p3", clock);
      expect(ws.popouts.at(-1)).toEqual(["p3"]);
      clock.t = 4_000;
      vi.advanceTimersByTime(4_000);
      expect(ws.popouts.at(-1)).toEqual(["p3"]);
      muted = true;
      clock.t = 4_000 + POPOUT_TIMEOUT_MS + 1;
      vi.advanceTimersByTime(POPOUT_TIMEOUT_MS + 2_000);
      expect(ws.popouts.at(-1)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives a hidden pop-out (its heartbeat throttled) much longer", () => {
    vi.useFakeTimers();
    const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("document", page);
    try {
      const base = hub();
      const sent: { t: string; hidden?: boolean }[] = [];
      let muted = false;
      const channel: LinkOptions["channel"] = (name) => {
        const ch = base(name);
        const post = ch.postMessage.bind(ch);
        ch.postMessage = (data: unknown) => {
          sent.push(data as { t: string; hidden?: boolean });
          if (!muted) post(data);
        };
        return ch;
      };
      const clock = { t: 0 };
      const ws = windowOf("workspace", channel, undefined, clock);
      windowOf("popout", channel, "p3", clock);
      // Minimised: it says so at once, then its timers all but stop.
      page.visibilityState = "hidden";
      page.dispatchEvent(new Event("visibilitychange"));
      expect(sent.at(-1)).toMatchObject({ t: "here", key: "p3", hidden: true });
      muted = true;
      clock.t = 60_000;
      vi.advanceTimersByTime(4_000);
      expect(ws.popouts.at(-1)).toEqual(["p3"]);
      clock.t = HIDDEN_POPOUT_TIMEOUT_MS + 1;
      vi.advanceTimersByTime(4_000);
      expect(ws.popouts.at(-1)).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("keeps to its own workspace's windows", () => {
    const channel = hub();
    const mine = windowOf("workspace", channel, undefined, undefined, "w1");
    const other = windowOf("workspace", channel, undefined, undefined, "w2");
    const otherPop = windowOf("popout", channel, "p2", undefined, "w2");
    expect(mine.popouts).toEqual([]);
    expect(other.popouts.at(-1)).toEqual(["p2"]);
    mine.sync.setState({ timeline: [1, 2], index: 1 });
    mine.store.setState({ tool: "xsect" });
    expect(otherPop.sync.getState().timeline).toEqual([]);
    expect(otherPop.store.getState().tool).toBe("inspect");
    // A pop-out's address names its workspace.
    expect(popoutUrl("p2", "w2")).toBe("/pro-window?view=p2&ws=w2");
  });

  it("brings open pop-outs up to date when the workspace reloads", () => {
    const channel = hub();
    const before = windowOf("workspace", channel);
    const pop = windowOf("popout", channel, "p2");
    pop.store.setState({ tool: "vector" });
    before.link.close();
    // The reloaded workspace (same id) starts from its saved state: it knows its pop-out at once, and brings it into line.
    const after = windowOf("workspace", channel);
    expect(after.popouts.at(-1)).toEqual(["p2"]);
    expect(pop.store.getState().tool).toBe("inspect");
  });

  it("lets the pop-out holding the time-basis panel set the timeline when the workspace shows none", () => {
    const channel = hub();
    const ws = windowOf("workspace", channel);
    const basisPop = windowOf("popout", channel, "p1");
    const otherPop = windowOf("popout", channel, "p2");
    ws.sync.setState({ timeline: [1, 2, 3], index: 2 });
    ws.link.setBasis("p1");
    expect(basisPop.basis.at(-1)).toBe(true);
    expect(otherPop.basis.at(-1)).toBe(false);
    // New scans in the pop-out: everyone's loop runs over them, and the workspace's clock knows what's buffered.
    basisPop.sync.setState({ timeline: [2, 3, 4], index: 1, ready: [true, true, false] });
    expect(ws.sync.getState()).toMatchObject({ timeline: [2, 3, 4], index: 1, ready: [true, true, false] });
    expect(otherPop.sync.getState().timeline).toEqual([2, 3, 4]);
    // A pop-out opened now learns who sets it.
    const late = windowOf("popout", channel, "p3");
    expect(late.sync.getState().timeline).toEqual([2, 3, 4]);
    expect(late.basis).toEqual([false]);
    // A panel is back in the workspace: it sets the timeline again.
    ws.link.setBasis(null);
    expect(basisPop.basis.at(-1)).toBe(false);
    basisPop.sync.setState({ timeline: [9] });
    expect(ws.sync.getState().timeline).toEqual([2, 3, 4]);
  });

  describe("Broadcast mode's picture", () => {
    /** The storage of a window; one opened by a page starts with a copy of that page's. */
    const inWindow = <T,>(saved: Map<string, string>, run: () => T): T => {
      vi.stubGlobal("sessionStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) });
      try {
        return run();
      } finally {
        vi.unstubAllGlobals();
      }
    };

    it("isn't steered by Professional mode in the tab that opened it", () => {
      const channel = hub();
      const tab = new Map<string, string>();
      const pro = windowOf("workspace", channel, undefined, undefined, inWindow(tab, workspaceId));
      const window = new Map(tab);
      const id = inWindow(window, () => airWorkspace("desk01"));
      const air = windowOf("workspace", channel, undefined, undefined, id);
      const airPop = windowOf("popout", channel, "p2", undefined, id);
      pro.store.setState({ panes: ["cc"] });
      pro.sync.setState({ camera: { lng: -84, lat: 30, zoom: 7, source: "p1" } });
      expect(air.store.getState().panes).toEqual(["ref"]);
      expect(air.sync.getState().camera).not.toMatchObject({ lng: -84 });
      // A panel popped out of the picture is the picture's.
      expect(pro.popouts).toEqual([]);
      expect(air.popouts.at(-1)).toEqual(["p2"]);
      airPop.store.setState({ panes: ["vel"] });
      expect(air.store.getState().panes).toEqual(["vel"]);
      expect(pro.store.getState().panes).toEqual(["cc"]);
      // The same after a reload, and another picture's isn't.
      expect(inWindow(window, () => airWorkspace("desk01"))).toBe(id);
      expect(inWindow(window, () => airWorkspace("desk02"))).not.toBe(id);
    });

    it("has a workspace of its own without controls in another window too", () => {
      const tab = new Map<string, string>();
      const own = inWindow(tab, workspaceId);
      const id = inWindow(tab, () => airWorkspace(null));
      expect(id).not.toBe(own);
      expect(inWindow(tab, () => airWorkspace(null))).toBe(id);
    });
  });
});
