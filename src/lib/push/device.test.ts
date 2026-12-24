import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pushDevice, shareIsInMenu } from "./device";
import { hintDue, noteHint, noteVisit } from "./visits";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const SAFARI = `${IPHONE} Version/18.6 Mobile/15E148 Safari/604.1`;
const NEW = `${IPHONE} Version/26.1 Mobile/15E148 Safari/604.1`;
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15";
const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

const on = (userAgent: string, { touchPoints = 5, standalone = false, able = false } = {}) => pushDevice({ userAgent, touchPoints, standalone, able });

describe("pushDevice", () => {
  it("sends an iPhone in Safari to the Home Screen, and one opened from there to the button", () => {
    expect([on(SAFARI), on(NEW), on(SAFARI, { able: true })]).toEqual(["add", "add", "add"]);
    expect(on(`${IPHONE} Mobile/15E148`, { standalone: true, able: true })).toBe("can");
  });
  it("knows an iOS that is too old, other browsers on an iPhone, and an iPad", () => {
    expect(on(SAFARI.replace("18_6", "16_3").replace("18.6", "16.3"))).toBe("update");
    expect(on(SAFARI.replace("18_6", "16_4").replace("18.6", "16.4"))).toBe("add");
    expect(on(SAFARI.replace("Version/18.6", "CriOS/143.0"))).toBe("safari");
    expect(on(`${IPHONE} Mobile/15E148 Instagram 400.0`)).toBe("safari");
    expect(on(IPAD)).toBe("ipad");
    expect(on(IPAD, { touchPoints: 0, able: true })).toBe("can");
  });
  it("goes by what other browsers have", () => expect([on(PC, { able: true }), on(PC)]).toEqual(["can", "no"]));
  it("knows where Safari has its Share button", () => expect([shareIsInMenu(NEW), shareIsInMenu(SAFARI)]).toEqual([true, false]));
});

describe("where it isn't offered", () => {
  const phone = { userAgent: SAFARI, maxTouchPoints: 5 };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  /** With the pages built for a server that offers it or not, in a browser that had it switched on before or not. */
  async function concerned(offered: boolean, before: boolean) {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_PUSH_WEB", offered ? "on" : "");
    const localStorage = { getItem: (k: string) => (before && k === "stormcentral:push" ? "1" : null) };
    vi.stubGlobal("localStorage", localStorage);
    vi.stubGlobal("window", { localStorage, matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("navigator", phone);
    const [{ thisDevice }, { pushConcerns }] = [await import("./device"), await import("../../components/alerts/push-keeper")];
    return [thisDevice() !== "no", pushConcerns()];
  }
  it("concerns nobody but those who have it on", async () => {
    expect(await concerned(false, false)).toEqual([false, false]);
    expect(await concerned(false, true)).toEqual([true, true]);
    expect(await concerned(true, false)).toEqual([true, true]);
  });
});

describe("the hint", () => {
  const storage = () => {
    const all = new Map<string, string>();
    return { getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => void all.set(k, v) };
  };
  beforeEach(() => {
    vi.stubGlobal("localStorage", storage());
    vi.stubGlobal("sessionStorage", storage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("never comes on the first visit, however long that is, and once after it", () => {
    noteVisit();
    expect([hintDue("steps"), hintDue("steps")]).toEqual([false, false]);
    vi.stubGlobal("sessionStorage", storage());
    expect(hintDue("steps")).toBe(true);
    noteHint("steps");
    expect([hintDue("steps"), hintDue("button")]).toEqual([false, true]);
  });
  it("stays away without storage", () => {
    vi.stubGlobal("localStorage", undefined);
    noteVisit();
    noteHint("steps");
    expect(hintDue("steps")).toBe(false);
  });
});
