// @ts-check
/**
 * Builds the desktop app with the system's own web view (shell/): on Windows the app and its installer, on a Mac the app and
 * its .dmg. Beside `npm run desktop:dist`, which builds the Electron app.
 *
 *   node scripts/shell-build.mjs [--tests]     → dist/shell/
 *
 * STORMCENTRAL_URL and STORMCENTRAL_BACKUP_URL are the addresses it opens; without them it's Storm Central's own site.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const shell = path.join(root, "shell");
const out = path.join(root, "dist", "shell");
const version = process.env.STORM_VERSION || JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
const tests = process.argv.includes("--tests");

/** @param {string} cmd @param {string[]} args @param {Record<string, string>} [env] */
function run(cmd, args, env = {}) {
  const r = spawnSync(cmd, args, { cwd: shell, stdio: "inherit", env: { ...process.env, STORM_VERSION: version, ...env } });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
/** The feed that the installed apps read, the Electron one too: the lines electron-builder writes. @param {string} file */
export function feed(file) {
  const bytes = readFileSync(file);
  const sum = createHash("sha512").update(bytes).digest("base64");
  const name = path.basename(file);
  return `version: ${version}\nfiles:\n  - url: ${name}\n    sha512: ${sum}\n    size: ${bytes.length}\npath: ${name}\nsha512: ${sum}\nreleaseDate: '${new Date().toISOString()}'\n`;
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
if (process.platform === "win32") {
  // The C runtime goes into the program: a fresh Windows doesn't have it.
  const env = { RUSTFLAGS: "-C target-feature=+crt-static" };
  run("cargo", ["build", "--release", "--locked", "-p", "storm-central", ...(tests ? ["--features", "tests"] : [])], env);
  const app = path.join(shell, "target", "release", "StormCentral.exe");
  copyFileSync(app, path.join(out, "StormCentral.exe"));
  if (!tests) {
    run("cargo", ["build", "--release", "--locked", "-p", "storm-setup"], { ...env, STORM_APP: app });
    const setup = path.join(out, `StormCentral-Setup-${version}.exe`);
    copyFileSync(path.join(shell, "target", "release", "storm-setup.exe"), setup);
    writeFileSync(path.join(out, "latest.yml"), feed(setup));
  }
} else {
  run("cargo", ["build", "--release", "--locked", "-p", "storm-central", ...(tests ? ["--features", "tests"] : [])]);
  copyFileSync(path.join(shell, "target", "release", "StormCentral"), path.join(out, "StormCentral"));
}
console.log(`✓ ${out}`);
