// @ts-check
/** Puts this checkout's desktop/ into an installed Electron app: node shell/test/with-ours.mjs <its folder>. For tests. */
import { execFileSync } from "node:child_process";
import { cpSync, readdirSync, renameSync } from "node:fs";
import path from "node:path";

const resources = path.join(process.argv[2] ?? "", "resources");
const app = path.join(resources, "app");
execFileSync(process.execPath, ["node_modules/@electron/asar/bin/asar.js", "extract", path.join(resources, "app.asar"), app], { stdio: "inherit" });
renameSync(path.join(resources, "app.asar"), path.join(resources, "app.asar.before"));
for (const f of readdirSync("desktop")) if (/^(assets|.*\.(mjs|cjs|js))$/.test(f)) cpSync(path.join("desktop", f), path.join(app, f), { recursive: true });
console.log("this checkout's shell is in it");
