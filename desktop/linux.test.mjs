import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { autostartEntry, canReplace, execPath, followProgram, opensAtLogin, setOpensAtLogin, trayHost, trayHostSoon } from "./linux.mjs";

let dir = "";
beforeEach(() => (dir = mkdtempSync(path.join(tmpdir(), "storm-linux-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("the tray", () => {
  it("is there only when the desktop says that it shows icons", async () => {
    expect(await trayHost(async () => "(<true>,)\n")).toBe(true);
    expect(await trayHost(async () => "(<false>,)\n")).toBe(false);
    // Plain GNOME has nobody of that name, and a small system no gdbus.
    expect(await trayHost(() => Promise.reject(new Error("ServiceUnknown")))).toBe(false);
  });

  it("is waited for at login, but not for good", async () => {
    let n = 0;
    expect(await trayHostSoon({ everyMs: 1, forMs: 500, ask: async () => (++n < 4 ? "(<false>,)" : "(<true>,)") })).toBe(true);
    expect(n).toBe(4);
    expect(await trayHostSoon({ everyMs: 1, forMs: 10, ask: async () => "(<false>,)" })).toBe(false);
  });
});

describe("opening at login", () => {
  const file = () => path.join(dir, "autostart", "storm-central.desktop");

  it("is a file of the person's own, that a desktop can switch off", () => {
    expect(opensAtLogin(file())).toBe(false);
    setOpensAtLogin(true, "/opt/StormCentral/storm-central", file());
    expect(opensAtLogin(file())).toBe(true);
    expect(readFileSync(file(), "utf8")).toContain('Exec="/opt/StormCentral/storm-central" --hidden\n');
    writeFileSync(file(), readFileSync(file(), "utf8").replace("enabled=true", "enabled=false"));
    expect(opensAtLogin(file())).toBe(false);
    setOpensAtLogin(false, "", file());
    expect(existsSync(file())).toBe(false);
    setOpensAtLogin(false, "", file());
  });

  it("follows an AppImage to its next version, and leaves alone what somebody switched off", () => {
    setOpensAtLogin(true, "/home/a/StormCentral-0.8.0.AppImage", file());
    expect(followProgram("/home/a/StormCentral-0.8.0.AppImage", file())).toBe(false);
    expect(followProgram("/home/a/StormCentral-0.9.0.AppImage", file())).toBe(true);
    expect(readFileSync(file(), "utf8")).toContain("0.9.0");
    writeFileSync(file(), `${autostartEntry("/x")}Hidden=true\n`);
    expect(followProgram("/y", file())).toBe(false);
    rmSync(file());
    expect(followProgram("/y", file())).toBe(false);
  });

  it("names a program in a folder with any name", () => {
    expect(execPath("/home/a b/app")).toBe('"/home/a b/app"');
    expect(execPath('/x/50%/$HOME/"q"')).toBe('"/x/50%%/\\\\$HOME/\\\\"q\\\\""');
  });
});

it("replaces only an AppImage it may write to", () => {
  const file = path.join(dir, "a.AppImage");
  expect(canReplace(null)).toBe(false);
  expect(canReplace(file)).toBe(false);
  writeFileSync(file, "");
  expect(canReplace(file)).toBe(true);
});

describe.skipIf(process.platform !== "linux")("the AppImage's start script", () => {
  /** @param {string} name @param {string} body */
  const program = (name, body) => {
    writeFileSync(path.join(dir, name), `#!/bin/bash\n${body}\n`);
    chmodSync(path.join(dir, name), 0o755);
  };
  /** @param {Record<string, string>} [env] @param {string[]} [args] */
  const start = (env = {}, args = []) => {
    const r = spawnSync(path.join(dir, "AppRun"), args, { encoding: "utf8", env: { PATH: `${path.join(dir, "bin")}:${process.env.PATH}`, LANG: "en_US.UTF-8", ...env } });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  beforeEach(() => {
    mkdirSync(path.join(dir, "bin"));
    copyFileSync(new URL("./resources/linux/AppRun", import.meta.url), path.join(dir, "AppRun"));
    chmodSync(path.join(dir, "AppRun"), 0o755);
    program("storm-central", 'echo "started: $*"; [ -n "$DIES" ] && kill -TRAP $$; exit 7');
    program("bin/zenity", 'echo "says: $*"');
  });

  it("never turns the sandbox off, whatever the system allows", () => {
    expect(readFileSync(path.join(dir, "AppRun"), "utf8")).not.toContain("--no-sandbox");
    for (const code of [0, 1]) {
      program("bin/unshare", `exit ${code}`);
      expect(start({}, ["stormcentral://open", "a b"])).toMatchObject({ code: 7, out: "started: stormcentral://open a b\n" });
    }
  });

  it("says why it can't start where the browser finds no sandbox", () => {
    program("bin/unshare", "exit 1");
    const said = start({ DIES: "1" });
    expect(said.code).toBe(1);
    expect(said.out).toContain("install the .deb file instead");
    expect(start({ DIES: "1", LANG: "es_MX.UTF-8" }).out).toContain("instala el archivo .deb");
  });

  it("doesn't open the app when an update has just been put in place as it quit", () => {
    expect(start({ APPIMAGE_EXIT_AFTER_INSTALL: "true" })).toMatchObject({ code: 0, out: "" });
  });
});
