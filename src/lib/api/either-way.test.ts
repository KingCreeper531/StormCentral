import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eitherWayWith } from "./either-way";
import { HttpError } from "./http-error";

const after = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const comes = async (ms: number) => (await after(ms), "code");
const fails = async (ms: number): Promise<string> => {
  await after(ms);
  throw new Error("no file");
};
/** A browser has one try for a file under way at a time. */
const once = (load: () => Promise<string>) => {
  let file: Promise<string> | undefined;
  return () => (file ??= load());
};
const hangs = () => new Promise<string>(() => {});

describe("a question the browser answers itself, or our server", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** `tries`: what each try for the file does; the last one goes on for later ones. Says who answered, and after how many ms. */
  function page(tries: (() => Promise<string>)[], { own = async () => "own", server = async () => "server", urgent = true }: { own?: () => Promise<string>; server?: () => Promise<string>; urgent?: boolean } = {}) {
    let n = 0;
    const [viaOwn, viaServer] = [vi.fn(own), vi.fn(server)];
    const eitherWay = eitherWayWith(() => tries[Math.min(n++, tries.length - 1)]!());
    const ask = async () => {
      const t = Date.now();
      let said: string | undefined;
      eitherWay(urgent, viaOwn, viaServer).then(
        (who) => (said = who),
        (err: Error) => (said = err.message),
      );
      await vi.advanceTimersByTimeAsync(0);
      while (!said && Date.now() - t < 120_000) await vi.advanceTimersByTimeAsync(50);
      return [said, Date.now() - t];
    };
    return { ask, viaOwn, viaServer };
  }
  const down = async (): Promise<string> => {
    throw new Error("server down");
  };

  it("doesn't bother our server when the file is there, or comes in time", async () => {
    for (const ms of [0, 2_900]) {
      const { ask, viaServer } = page([() => comes(ms)]);
      expect((await ask())[0]).toBe("own");
      expect(viaServer).not.toHaveBeenCalled();
    }
  });

  it("asks our server after three seconds when the file hangs, and at once the next time", async () => {
    const { ask } = page([hangs]);
    expect(await ask()).toEqual(["server", 3_000]);
    expect(await ask()).toEqual(["server", 0]);
  });

  it("asks our server at once when the file fails, also when that takes a while", async () => {
    expect(await page([() => fails(0)]).ask()).toEqual(["server", 0]);
    expect(await page([() => fails(1_500)]).ask()).toEqual(["server", 1_500]);
  });

  it("goes back to the browser's own way once the file can be had", async () => {
    // It fails for the first question, which doesn't ask for it twice, and is there for the second.
    const { ask, viaServer } = page([() => fails(0), () => comes(0)]);
    expect((await ask())[0]).toBe("server");
    // Not with each quick repeat of a question.
    expect((await ask())[0]).toBe("server");
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await ask())[0]).toBe("own");
    expect(viaServer).toHaveBeenCalledTimes(2);
  });

  it("takes whichever answers first once both are on their way", async () => {
    const slow = async () => (await after(20_000), "server");
    expect(await page([once(() => comes(6_000))], { server: slow }).ask()).toEqual(["own", 6_000]);
    const { ask, viaOwn } = page([once(() => comes(6_000))], { server: async () => (await after(1_000), "server") });
    expect(await ask()).toEqual(["server", 4_000]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(viaOwn).not.toHaveBeenCalled();
  });

  it("doesn't wait for our server's silence when the file comes after all", async () => {
    expect(await page([once(() => comes(6_000))], { server: hangs }).ask()).toEqual(["own", 6_000]);
  });

  it("begins the browser's own way beside our server only for a place's warnings", async () => {
    const calm = page([once(() => comes(11_000))], { urgent: false, server: async () => (await after(8_000), "server") });
    expect(await calm.ask()).toEqual(["server", 18_000]);
    expect(calm.viaOwn).not.toHaveBeenCalled();
    expect(await page([once(() => comes(11_000))], { urgent: false, server: down }).ask()).toEqual(["own", 11_000]);
  });

  it("goes on through the file when our server is down, and the other way round", async () => {
    expect(await page([once(() => comes(6_000))], { server: down }).ask()).toEqual(["own", 6_000]);
    const own = async (): Promise<string> => {
      throw new Error("weather service down");
    };
    expect(await page([once(() => comes(3_500))], { own, server: async () => (await after(4_000), "server") }).ask()).toEqual(["server", 7_000]);
  });

  it("fails soon when neither way answers, so that it's asked again", async () => {
    expect(await page([hangs], { server: down }).ask()).toEqual(["server down", 8_000]);
    const [said, ms] = await page([() => fails(0)], { server: down }).ask();
    expect(said).toBe("server down");
    expect(ms).toBeLessThan(100);
  });

  it("takes our server's word that it can't answer such a question", async () => {
    const abroad = async (): Promise<string> => {
      throw new HttpError("Not in the US", 400);
    };
    expect(await page([hangs], { server: abroad }).ask()).toEqual(["Not in the US", 3_000]);
  });

  it("waits longer for the file when it's not about a place's warnings", async () => {
    expect(await page([hangs], { urgent: false }).ask()).toEqual(["server", 10_000]);
  });
});
