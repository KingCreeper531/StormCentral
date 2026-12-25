// @ts-check
import { execFile } from "node:child_process";
import { accessSync, constants, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/**
 * What only the Linux app needs. No Electron imports, so it's tested on its own (linux.test.mjs).
 *
 * - The tray: KDE, Cinnamon, XFCE and others have one, Ubuntu's GNOME too, plain GNOME only with an extension. Electron
 *   makes an icon either way and doesn't say that nobody shows it, so the desktop is asked. Without a tray the app
 *   can't be closed to it: a hidden window would have no way back.
 * - Opening at login: Electron has it for Windows and macOS only. Here it's a file in ~/.config/autostart, which
 *   every desktop reads, on X11 and Wayland alike.
 */

/** The AppImage this runs from, or null: installed from the .deb, or a build folder. */
export const appImage = () => (process.platform === "linux" && process.env.APPIMAGE) || null;

/** Whether an AppImage can put its next version in its own place: some people keep it where only root may write. @param {string | null} file */
export function canReplace(file) {
  if (!file) return false;
  try {
    accessSync(file, constants.W_OK);
    accessSync(path.dirname(file), constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** @typedef {(cmd: string, args: string[]) => Promise<string>} Run */

/** @type {Run} */
const run = (cmd, args) =>
  new Promise((ok, no) => {
    // Not with the libraries an AppImage brings for itself.
    execFile(cmd, args, { timeout: 3_000, env: { ...process.env, LD_LIBRARY_PATH: "" } }, (err, out) => (err ? no(err) : ok(out)));
  });

/** Whether something on this desktop shows tray icons. Not when it can't be asked: then nothing is promised. @param {Run} [ask] */
export async function trayHost(ask = run) {
  try {
    const out = await ask("gdbus", [
      "call", "--session", "--timeout", "2",
      "--dest", "org.kde.StatusNotifierWatcher",
      "--object-path", "/StatusNotifierWatcher",
      "--method", "org.freedesktop.DBus.Properties.Get",
      "org.kde.StatusNotifierWatcher", "IsStatusNotifierHostRegistered",
    ]);
    return /<true>/.test(out);
  } catch {
    return false;
  }
}

/** The same at login, when the desktop's own parts may still be starting. @param {{ forMs?: number, everyMs?: number, ask?: Run }} [o] */
export async function trayHostSoon({ forMs = 30_000, everyMs = 1_000, ask = run } = {}) {
  for (const until = Date.now() + forMs; ; ) {
    if (await trayHost(ask)) return true;
    if (Date.now() + everyMs > until) return false;
    await new Promise((ok) => setTimeout(ok, everyMs));
  }
}

const AUTOSTART = "storm-central.desktop";
const autostartFile = () => path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), ".config"), "autostart", AUTOSTART);

/** A program's path as an Exec key has it (Desktop Entry Specification, "The Exec key"): quoted for the command, then escaped as a string. @param {string} file */
export const execPath = (file) => `"${file.replace(/["`$\\]/g, "\\$&")}"`.replace(/\\/g, "\\\\").replace(/%/g, "%%");

/** @param {string} program */
export const autostartEntry = (program) =>
  ["[Desktop Entry]", "Type=Application", "Name=Storm Central", `Exec=${execPath(program)} --hidden`, "Icon=storm-central", "Terminal=false", "X-GNOME-Autostart-enabled=true", ""].join("\n");

/** Desktops that let people switch an entry off leave the file and mark it. @param {string} [file] */
export function opensAtLogin(file = autostartFile()) {
  try {
    const text = readFileSync(file, "utf8");
    return !/^\s*(Hidden\s*=\s*true|X-GNOME-Autostart-enabled\s*=\s*false)\s*$/im.test(text);
  } catch {
    return false;
  }
}

/** @param {boolean} on @param {string} program @param {string} [file] */
export function setOpensAtLogin(on, program, file = autostartFile()) {
  if (!on) {
    rmSync(file, { force: true });
    return;
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, autostartEntry(program));
  renameSync(`${file}.tmp`, file);
}

/** An AppImage has its version in its name, so after an update, or moved to another folder, the entry would start nothing. @param {string} program @param {string} [file] */
export function followProgram(program, file = autostartFile()) {
  if (!opensAtLogin(file) || readFileSync(file, "utf8").includes(`Exec=${execPath(program)} `)) return false;
  setOpensAtLogin(true, program, file);
  return true;
}
