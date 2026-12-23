import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** The part of vps/setup.sh that takes the web app's settings, run for real; the terminal is a pipe. */
const setup = readFileSync(path.resolve(import.meta.dirname, "../vps/setup.sh"), "utf8");
const part = setup.slice(setup.indexOf("# The web app's settings (.env.example lists them)"), setup.indexOf("  # Links in emails (password reset)"));

const URL = "libsql://weather-someone.example.turso.io";
const TOKEN = "eyJhbGciOiJFZERTQSJ9.eyJhIjoicnciLCJpZCI6IjEifQ.c2lnbmF0dXJl_-1";
const OTHER = "eyJhbGciOiJFZERTQSJ9.eyJhIjoicm8iLCJpZCI6IjIifQ.b3RoZXI";

let dir = "";
beforeEach(() => void (dir = mkdtempSync(path.join(tmpdir(), "setup-database-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Pastes these lines, then the empty one that ends them. */
function paste(...lines: string[]) {
  const script = `set -euo pipefail
exec < <(cat)
CONF=${dir} APP_DOMAIN=app.test
warn() { echo "$*" >&2; }
${part.replaceAll("/dev/tty", "/dev/stdin")}
fi`;
  const { stdout, stderr, status } = spawnSync("bash", ["-c", script], { input: `${lines.join("\n")}\n\n`, encoding: "utf8" });
  const file = path.join(dir, "app.env");
  // Whatever it says, it never says the value; and nothing half-written stays.
  for (const secret of ["eyJhb", "c2lnbmF0dXJl", "weather-someone", "my-weather"]) expect(stdout + stderr).not.toContain(secret);
  expect(readdirSync(dir).filter((f) => f !== "app.env")).toEqual([]);
  return { said: stderr, status, saved: existsSync(file) ? readFileSync(file, "utf8").split("\n") : null };
}

describe.skipIf(process.platform !== "linux")("vps/setup.sh's database settings", () => {
  it("are saved as pasted when they look right, for nobody else to read", () => {
    const { saved, said, status } = paste(`DATABASE_URL=${URL}`, `DATABASE_AUTH_TOKEN=${TOKEN}`, 'CONTACT="a b"');
    expect(status, said).toBe(0);
    expect(saved).toEqual(expect.arrayContaining([`DATABASE_URL=${URL}`, `DATABASE_AUTH_TOKEN=${TOKEN}`, 'CONTACT="a b"']));
    expect(statSync(path.join(dir, "app.env")).mode & 0o077).toBe(0);
    expect(paste(`TURSO_DATABASE_URL=https://db.example.test:8443`, `TURSO_AUTH_TOKEN=${TOKEN}`).status).toBe(0);
  });

  it("lose the quotes and spaces around them", () => {
    for (const [url, token] of [
      [`DATABASE_URL="${URL}"`, `DATABASE_AUTH_TOKEN="${TOKEN}"`],
      [`  DATABASE_URL = '${URL}' `, `DATABASE_AUTH_TOKEN= " ${TOKEN} " \r`],
      [`DATABASE_URL=“${URL}”`, `DATABASE_AUTH_TOKEN=\`${TOKEN}\``],
    ] as const) {
      const { saved, said, status } = paste(url, token);
      expect(status, said).toBe(0);
      expect(saved).toEqual(expect.arrayContaining([`DATABASE_URL=${URL}`, `DATABASE_AUTH_TOKEN=${TOKEN}`]));
      rmSync(path.join(dir, "app.env"));
    }
  });

  it("are refused with the reason, and nothing is saved", () => {
    const cases: [string, string | null, string][] = [
      [URL, null, "no DATABASE_AUTH_TOKEN"],
      [URL, "", "no DATABASE_AUTH_TOKEN"],
      [URL, `${TOKEN}${OTHER}`, "more than one token"],
      [URL, `${TOKEN} ${OTHER}`, "more than one token"],
      [URL, `DATABASE_AUTH_TOKEN=${TOKEN}`, "a name in front"],
      [URL, "my-weather-token", "starts with eyJ"],
      [URL, TOKEN.split(".").slice(0, 2).join("."), "three parts"],
      [URL, URL, "starts with eyJ"],
      [TOKEN, URL, "DATABASE_URL isn't"],
      [`${URL} ${TOKEN}`, TOKEN, "DATABASE_URL isn't"],
      ["weather-someone", TOKEN, "DATABASE_URL isn't"],
      ["", TOKEN, "DATABASE_URL isn't"],
    ];
    for (const [url, token, why] of cases) {
      const { saved, said, status } = paste(`DATABASE_URL=${url}`, ...(token == null ? [] : [`DATABASE_AUTH_TOKEN=${token}`]));
      expect(status, why).toBe(1);
      expect(said).toContain(why);
      expect(said).toContain("othing changed");
      expect(saved).toBeNull();
    }
  });

  it("need no token for a local file", () => {
    const { saved, said, status } = paste("DATABASE_URL=file:/var/lib/weather.db");
    expect(status, said).toBe(0);
    expect(saved).toContain("DATABASE_URL=file:/var/lib/weather.db");
  });

  it("already on the server are kept, with a word about ones that can't work", () => {
    const file = path.join(dir, "app.env");
    writeFileSync(file, `DATABASE_URL="${URL}"\nDATABASE_AUTH_TOKEN="${TOKEN}"\n`);
    expect(paste()).toMatchObject({ status: 0, said: "" });
    const before = `DATABASE_URL=${URL}\nDATABASE_AUTH_TOKEN=${TOKEN}${OTHER}\n`;
    writeFileSync(file, before);
    const { said, status } = paste();
    expect(status).toBe(0);
    expect(said).toContain("more than one token");
    expect(readFileSync(file, "utf8")).toBe(before);
  });

  it("already on the server are read the way the app's service hands them over", () => {
    const file = path.join(dir, "app.env");
    const run = (url: string, token: string) => {
      const before = `DATABASE_URL=${url}\nDATABASE_AUTH_TOKEN=${token}\n`;
      writeFileSync(file, before);
      const { said, status } = paste();
      expect(status).toBe(0);
      expect(readFileSync(file, "utf8")).toBe(before);
      return said;
    };
    // systemd drops one pair of plain quotes around a value, and spaces outside them.
    for (const token of [`'${TOKEN}'`, `  "${TOKEN}"  `, ` ${TOKEN} `, `${TOKEN}\r`]) expect(run(`"${URL}"`, token)).toBe("");
    // These reach the app as they are, and the database turns them away.
    for (const token of [`“${TOKEN}”`, `\`${TOKEN}\``, `" ${TOKEN} "`, `${TOKEN}"`, `"${TOKEN}`, `"'${TOKEN}'"`]) {
      expect(run(URL, token), token.replace(TOKEN, "…")).toContain("DATABASE_AUTH_TOKEN isn't a database token");
    }
    expect(run(`“${URL}”`, TOKEN)).toContain("DATABASE_URL isn't an address");
  });
});
