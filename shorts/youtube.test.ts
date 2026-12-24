import { afterEach, describe, expect, it, vi } from "vitest";
import { accessToken, addToPlaylist, makePrivate, passing, uploadVideo, videoId } from "./youtube";

afterEach(() => vi.unstubAllGlobals());

describe("the login", () => {
  const login = (statuses: number[]) => {
    const asked = vi.fn(async () => {
      const status = statuses.shift()!;
      if (!status) throw new TypeError("fetch failed");
      return Response.json(status === 200 ? { access_token: "token" } : { error: "invalid_grant" }, { status });
    });
    vi.stubGlobal("fetch", asked);
    return { asked, token: accessToken({ clientId: "", clientSecret: "", refreshToken: "" }, [0, 0]) };
  };

  it("is tried again when Google doesn't answer", async () => {
    await expect(login([0, 503, 200]).token).resolves.toBe("token");
    const down = await login([503, 503, 503]).token.catch((err: unknown) => err);
    expect(passing(down)).toBe(true);
  });

  it("fails at once when it's refused", async () => {
    const { asked, token } = login([400, 200]);
    const refused = await token.catch((err: unknown) => err);
    expect([passing(refused), asked.mock.calls.length]).toEqual([false, 1]);
  });
});

describe("addToPlaylist", () => {
  /** fetch finding the playlist, then answering the inserts with `statuses` in turn. */
  function playlist(statuses: number[]) {
    const inserts: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/playlists?")) return new Response(JSON.stringify({ items: [{ id: "PL1", snippet: { title: "Daily Severe Weather Outlook" } }] }), { status: 200 });
      const status = statuses[inserts.length] ?? 200;
      inserts.push(status);
      return new Response(JSON.stringify(status === 200 ? { id: "item" } : { error: { message: "The operation was aborted." } }), { status });
    });
    return inserts;
  }

  it("tries again when YouTube aborts the insert", async () => {
    const inserts = playlist([409, 503]);
    await addToPlaylist("vid", "Daily Severe Weather Outlook", "", "token", [0, 0]);
    expect(inserts).toEqual([409, 503, 200]);
  });

  it("gives up after the retries, and at once on other errors", async () => {
    expect(playlist([409, 409, 409])).toBeDefined();
    await expect(addToPlaylist("vid", "Daily Severe Weather Outlook", "", "token", [0, 0])).rejects.toThrow("(409)");
    const inserts = playlist([403]);
    await expect(addToPlaylist("vid", "Daily Severe Weather Outlook", "", "token", [0, 0])).rejects.toThrow("(403)");
    expect(inserts).toEqual([403]);
  });
});

describe("making a video again", () => {
  it("reads the id from any kind of link, and nothing else", () => {
    for (const link of ["UkgSBBpgOh8", "https://youtu.be/UkgSBBpgOh8", "https://youtube.com/shorts/UkgSBBpgOh8", "https://www.youtube.com/watch?v=UkgSBBpgOh8&t=5s", " https://m.youtube.com/watch?app=x&v=UkgSBBpgOh8 "]) expect(videoId(link)).toBe("UkgSBBpgOh8");
    for (const other of ["", "https://example.com/UkgSBBpgOh8", "https://youtube.com/@Storm_CentralWX", "UkgSBBpgOh"]) expect(videoId(other)).toBeNull();
  });

  /** The Data API holding one video; what was sent to it. */
  function video(privacyStatus: string | null) {
    const sent: { method: string; body: unknown }[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      if (init.method === "PUT") sent.push({ method: "PUT", body: JSON.parse(String(init.body)) });
      const status = { privacyStatus, uploadStatus: "processed", embeddable: true, license: "youtube", publicStatsViewable: true, madeForKids: false, selfDeclaredMadeForKids: false };
      return new Response(JSON.stringify({ items: privacyStatus ? [{ id: "UkgSBBpgOh8", status }] : [] }), { status: 200 });
    });
    return sent;
  }

  it("makes the older copy private and keeps its other settings", async () => {
    const sent = video("public");
    await makePrivate("UkgSBBpgOh8", "token");
    expect(sent).toEqual([{ method: "PUT", body: { id: "UkgSBBpgOh8", status: { embeddable: true, license: "youtube", publicStatsViewable: true, selfDeclaredMadeForKids: false, privacyStatus: "private" } } }]);
  });

  it("leaves one that's private already alone, and says when there's no such video", async () => {
    expect(video("private")).toEqual([]);
    await makePrivate("UkgSBBpgOh8", "token");
    video(null);
    await expect(makePrivate("UkgSBBpgOh8", "token")).rejects.toThrow("No video UkgSBBpgOh8");
  });
});

describe("an upload whose answer got lost", () => {
  const META = { title: "Snow totals", description: "", tags: [], privacy: "public" } as unknown as Parameters<typeof uploadVideo>[1];
  /** YouTube answering the upload itself with `put`, and the question about what it has with `status`. */
  function youtube(put: () => Response, status: () => Response) {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (init.method === "POST") return new Response("", { headers: { location: "https://upload.example/1" } });
      const range = (init.headers as Record<string, string>)["Content-Range"];
      asked.push(range ? "status" : "video");
      return range ? status() : put();
    });
    const id = uploadVideo(import.meta.filename, META, "token");
    id.catch(() => {});
    return { id, asked, done: () => vi.runAllTimersAsync() };
  }
  afterEach(() => vi.useRealTimers());
  const drop = () => {
    throw new TypeError("fetch failed");
  };

  it("is found again instead of going up twice", async () => {
    const y = youtube(drop, () => Response.json({ id: "abcdefghijk" }));
    await y.done();
    expect(await y.id).toBe("abcdefghijk");
    expect(y.asked).toEqual(["video", "status"]);
  });

  it("is a failure when YouTube doesn't have all of it", async () => {
    const y = youtube(() => new Response("", { status: 503 }), () => new Response(null, { status: 308 }));
    await y.done();
    await expect(y.id).rejects.toThrow("Uploading the video failed (503)");
    expect(y.asked).toEqual(["video", "status"]);
  });

  it("isn't asked about when YouTube refused it", async () => {
    const y = youtube(() => Response.json({ error: { message: "quotaExceeded" } }, { status: 403 }), drop);
    await y.done();
    await expect(y.id).rejects.toThrow("quotaExceeded");
    expect(y.asked).toEqual(["video"]);
  });
});
