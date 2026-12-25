import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { DatabaseDown } from "@/components/community/database-down";
import { getSessionUser } from "@/lib/auth/session";
import { COMMUNITY } from "@/lib/i18n/es/community";
import { getProfile } from "@/lib/server/community-repo";
import { blockedBetween, isBlocking } from "@/lib/server/moderation-repo";
import ModerationPage from "./moderation/page.server";
import ProfilePage from "./u/[username]/page.server";

vi.mock("@/lib/auth/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/server/community-repo", () => ({ getProfile: vi.fn() }));
vi.mock("@/lib/server/moderation-repo", () => ({ isBlocking: vi.fn(), blockedBetween: vi.fn() }));

const down = Object.assign(new Error("connect to libsql://secret-address refused"), { code: "ECONNREFUSED" });
const user = (id: string, moderator = false) => ({ id, username: id, displayName: id, avatarHue: 1, avatarUrl: null, moderator, suspendedUntil: null });
const somebody = { ...user("somebody"), createdAt: 0, bio: null, avatarMediaId: null, reputation: 1, posts: 2, nwsConfirmed: 0, developer: false, trusted: false } as unknown as Awaited<ReturnType<typeof getProfile>>;
const profile = (username = "somebody") => ProfilePage({ params: Promise.resolve({ username }) }) as Promise<ReactElement<{ text?: string }>>;
const moderation = () => ModerationPage() as Promise<ReactElement<{ text?: string }>>;
let said: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  said = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(getProfile).mockReset().mockResolvedValue(somebody);
  vi.mocked(getSessionUser).mockReset().mockResolvedValue(null);
  vi.mocked(isBlocking).mockReset().mockResolvedValue(false);
  vi.mocked(blockedBetween).mockReset().mockResolvedValue(false);
});
afterEach(() => said.mockRestore());

const saysSo = (page: ReactElement<{ text?: string }>, text: string) => {
  expect(page.type).toBe(DatabaseDown);
  expect(page.props.text).toBe(text);
  expect(COMMUNITY[text]).toBeTruthy();
  expect(said.mock.calls.flat().join(" ")).toContain("ECONNREFUSED");
  expect(said.mock.calls.flat().join(" ")).not.toContain("secret-address");
};

it("a profile says that it can't be loaded, whichever question the database doesn't answer", async () => {
  vi.mocked(getProfile).mockRejectedValueOnce(down);
  saysSo(await profile(), "This profile can't be loaded right now.");
  vi.mocked(getSessionUser).mockRejectedValueOnce(down);
  saysSo(await profile(), "This profile can't be loaded right now.");
  vi.mocked(getSessionUser).mockResolvedValue(user("viewer"));
  vi.mocked(blockedBetween).mockRejectedValueOnce(down);
  saysSo(await profile(), "This profile can't be loaded right now.");
});

it("one that doesn't exist stays not found, and one that does is shown", async () => {
  expect((await profile()).type).not.toBe(DatabaseDown);
  vi.mocked(getProfile).mockResolvedValue(null);
  await expect(profile()).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  await expect(profile("no/such name")).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  expect(said).not.toHaveBeenCalled();
});

it("the moderation page says so too, and stays not found for everybody else", async () => {
  vi.mocked(getSessionUser).mockRejectedValueOnce(down);
  saysSo(await moderation(), "The moderation page can't be loaded right now.");
  await expect(moderation()).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  vi.mocked(getSessionUser).mockResolvedValue(user("viewer"));
  await expect(moderation()).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  vi.mocked(getSessionUser).mockResolvedValue(user("mod", true));
  expect((await moderation()).type).not.toBe(DatabaseDown);
});
