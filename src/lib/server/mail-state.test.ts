import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mailbox = vi.hoisted(() => ({ says: null as Error | null }));
vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({
      sendMail: async () => {
        if (mailbox.says) throw mailbox.says;
      },
    }),
  },
}));
const LIMIT = Object.assign(new Error("Can't send mail - all recipients were rejected: 550 5.4.5 Daily user sending limit exceeded."), { code: "EENVELOPE", responseCode: 550 });
const NOBODY = Object.assign(new Error("Can't send mail - all recipients were rejected: 553 5.1.3 The recipient address isn't valid"), { code: "EENVELOPE", responseCode: 553 });
const OURS = Object.assign(new Error("Mail command failed: 553 5.1.8 Sender address rejected: Domain not found"), { code: "EENVELOPE", responseCode: 553 });

let mailer: typeof import("./mailer");
/** How many of these were refused. */
async function send(times: number, says: Error | null) {
  mailbox.says = says;
  let no = 0;
  for (let i = 0; i < times; i++) await mailer.sendMail({ to: "kim@example.com", subject: "s", text: "t", html: "h" }).catch(() => no++);
  return no;
}
const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubEnv("SMTP_URL", "smtp://x");
  vi.resetModules();
  mailer = await import("./mailer");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("says that the mailbox refuses our mails after more than three in an hour, and until one goes out again", async () => {
  await send(1, null);
  expect(mailer.mailState()).toBe("sending");
  expect(await send(2, LIMIT)).toBe(2);
  expect(mailer.mailState()).toBeUndefined();
  await send(2, LIMIT);
  expect(mailer.mailState()).toBe("refused");
  // Nobody asked for one since: that says nothing.
  later(120);
  expect(mailer.mailState()).toBe("refused");
  await send(1, null);
  expect(mailer.mailState()).toBe("sending");
});

it("says that they go out only once one has: a server that has just started doesn't know", async () => {
  expect(mailer.mailState()).toBeUndefined();
  await send(4, LIMIT);
  expect(mailer.mailState()).toBe("refused");
  // Started again, with the same mailbox.
  vi.resetModules();
  mailer = await import("./mailer");
  expect(mailer.mailState()).toBeUndefined();
  await send(1, LIMIT);
  expect(mailer.mailState()).toBeUndefined();
  await send(1, null);
  expect(mailer.mailState()).toBe("sending");
});

it("doesn't count what's hours apart, or an address that isn't one", async () => {
  for (let i = 0; i < 8; i++) {
    await send(1, LIMIT);
    later(12);
    await send(1, null);
    later(13);
  }
  expect(mailer.mailState()).toBe("sending");
  expect(await send(20, NOBODY)).toBe(20);
  expect(mailer.mailState()).toBe("sending");
});

it("doesn't count what's only tried again", async () => {
  await send(1, null);
  mailbox.says = LIMIT;
  const mail = { to: "kim@example.com", subject: "s", text: "t", html: "h" };
  for (let i = 0; i < 6; i++) await expect(mailer.sendMail(mail, { again: true })).rejects.toBe(LIMIT);
  expect(mailer.mailState()).toBe("sending");
  // That one went out says the same as ever.
  await send(4, LIMIT);
  later(61);
  expect(mailer.mailState()).toBe("refused");
  mailbox.says = null;
  await mailer.sendMail(mail, { again: true });
  expect(mailer.mailState()).toBe("sending");
});

it("says it too when the last three were refused, however far apart, until one goes out", async () => {
  await send(1, null);
  for (const [i, state] of [undefined, undefined, "refused", "refused"].entries()) {
    later(26 * 60);
    // The address' own fault says nothing, neither way.
    await send(2, NOBODY);
    await send(1, LIMIT);
    expect([i, mailer.mailState()]).toEqual([i, state]);
  }
  later(26 * 60);
  await send(1, null);
  expect(mailer.mailState()).toBe("sending");
  await send(2, LIMIT);
  expect(mailer.mailState()).toBeUndefined();
});

it("says nothing where there's no mailbox", () => {
  vi.stubEnv("SMTP_URL", "");
  expect(mailer.mailState()).toBeUndefined();
});

it("counts it as the mailbox's when our own address is refused: then nobody gets one", async () => {
  await send(1, null);
  await send(4, NOBODY);
  expect(mailer.mailState()).not.toBe("refused");
  await send(4, OURS);
  expect(mailer.mailState()).toBe("refused");
});
