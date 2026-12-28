import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// The steps of the scheduled jobs that talk to GitHub, as they are in the workflow files, against a real repository
// whose first answers get lost. Before, one lost answer failed the job, and its owner got a mail.
const root = path.resolve(import.meta.dirname, "..");
const realGit = execFileSync("which", ["git"], { encoding: "utf8" }).trim();

/** A step's script out of a workflow file. */
function step(workflow: string, name: string): string {
  const text = readFileSync(path.join(root, ".github/workflows", workflow), "utf8");
  const [, body] = new RegExp(`- name: ${name}\\n(?:        .*\\n)*?        run: \\|\\n((?:          .*\\n|\\n)+)`).exec(text)!;
  return body!.replace(/^ {10}/gm, "");
}

describe("jobs that GitHub doesn't answer for a moment", () => {
  let dir: string;
  let env: Record<string, string>;
  const git = (cwd: string, ...args: string[]) => execFileSync(realGit, ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "try-again-"));
    for (const d of ["bin", "tmp", "home", "work/scripts"]) mkdirSync(path.join(dir, d), { recursive: true });
    const work = path.join(dir, "work");
    execFileSync(realGit, ["init", "-q", "--bare", path.join(dir, "origin.git")]);
    git(dir, "init", "-q", "-b", "main", work);
    cpSync(path.join(root, "scripts/try-again.sh"), path.join(work, "scripts/try-again.sh"));
    git(work, "add", "-A");
    git(work, "commit", "-qm", "main");
    git(work, "remote", "add", "origin", path.join(dir, "origin.git"));
    git(work, "push", "-q", "origin", "main");
    // The connection: each kind of question fails LOST times first. "after": it got there, and only the answer is lost.
    writeFileSync(
      path.join(dir, "bin/git"),
      `#!/usr/bin/env bash
for a in "$@"; do case "$a" in fetch|push|ls-remote)
  n=$(cat "$LOST_DIR/$a" 2>/dev/null || echo 0)
  if [ "$n" -lt "$LOST" ]; then
    echo $((n + 1)) > "$LOST_DIR/$a"
    [ "$LOST_WHEN" = after ] && ${realGit} "$@" > /dev/null 2>&1
    echo "fatal: unable to access 'https://github.com/'" >&2; exit 128
  fi ;; esac; done
exec ${realGit} "$@"
`,
    );
    chmodSync(path.join(dir, "bin/git"), 0o755);
    env = { PATH: `${path.join(dir, "bin")}:${process.env.PATH}`, HOME: path.join(dir, "home"), RUNNER_TEMP: path.join(dir, "tmp"), GITHUB_WORKSPACE: work, TRY_AGAIN_WAITS: "0 0 0", LOST_DIR: path.join(dir, "tmp"), LOST: "1", LOST_WHEN: "before" };
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  /** Runs a step as GitHub does, its answers lost anew; returns how it ended. */
  const run = (workflow: string, name: string, cwd = "work", more: Record<string, string> = {}) => {
    for (const what of ["fetch", "push", "ls-remote"]) rmSync(path.join(dir, "tmp", what), { force: true });
    const { status, stderr } = spawnSync("bash", ["--noprofile", "--norc", "-e", "-c", step(workflow, name)], { cwd: path.join(dir, cwd), env: { ...env, ...more } as never, encoding: "utf8" });
    return { status, stderr };
  };
  /** Puts `file` on a branch of the server that holds nothing else. */
  const onServer = (branch: string, file: string) => {
    const at = path.join(dir, `made-${branch}`);
    git(dir, "init", "-q", "-b", branch, at);
    writeFileSync(path.join(at, file), "{}\n");
    git(at, "add", "-A");
    git(at, "commit", "-qm", "before");
    git(at, "push", "-q", path.join(dir, "origin.git"), branch);
  };
  const served = (branch: string) => git(path.join(dir, "origin.git"), "ls-tree", "-r", "--name-only", branch).trim().split("\n");

  const GET = [
    ["auto-outlook.yml", "Get the published outlook", ["outlook-data"]],
    ["outlook-record.yml", "Get what was kept", ["outlook-record-data"]],
    ["forecast-record.yml", "Get the record so far", ["forecast-record-data"]],
    ["next-hour-record.yml", "Get the record so far", ["next-hour-record-data"]],
    ["weather-stories.yml", "Get the published stories", ["stories-data", "stories-pictures"]],
  ] as const;

  it.each(GET)("%s: gets its branch with the second try", (workflow, name, branches) => {
    for (const b of branches) onServer(b, "kept.json");
    expect(run(workflow, name)).toMatchObject({ status: 0 });
    for (const b of branches) expect(existsSync(path.join(dir, "tmp", branches.length > 1 || b === "outlook-data" ? b : "data", "kept.json")), b).toBe(true);
  });

  it.each(GET)("%s: fails when GitHub stays away, and never starts the branch anew over it", (workflow, name, branches) => {
    for (const b of branches) onServer(b, "kept.json");
    expect(run(workflow, name, "work", { LOST: "99" }).status).not.toBe(0);
    expect(existsSync(path.join(dir, "tmp", branches.length > 1 || branches[0] === "outlook-data" ? branches[0] : "data"))).toBe(false);
  });

  it("start with an empty branch where there's none", () => {
    expect(run("forecast-record.yml", "Get the record so far", "work", { LOST: "0" }).status).toBe(0);
    rmSync(path.join(dir, "tmp/data"), { recursive: true });
    git(path.join(dir, "work"), "worktree", "prune");
    expect(run("next-hour-record.yml", "Get the record so far", "work", { LOST: "0" }).status).toBe(0);
    expect(run("weather-stories.yml", "Get the published stories", "work", { LOST: "0" }).status).toBe(0);
    expect(run("auto-outlook.yml", "Get the published outlook", "work", { LOST: "0" }).status).toBe(0);
  });

  // An answer can also get lost after the push went through: then the next try finds it there already.
  it.each(["before", "after"])("the outlook and the stories are out with the second push (answer lost %s it)", (LOST_WHEN) => {
    onServer("outlook-data", "outlook.json");
    onServer("stories-data", "stories.json");
    onServer("stories-pictures", "old.webp");
    expect(run("auto-outlook.yml", "Get the published outlook").status).toBe(0);
    writeFileSync(path.join(dir, "tmp/outlook-data/outlook.json"), '{"run":2}\n');
    expect(run("auto-outlook.yml", "Publish", "tmp/outlook-data", { LOST_WHEN })).toMatchObject({ status: 0 });
    expect(served("outlook-data")).toEqual(["outlook.json", "vercel.json", "website/vercel.json"]);

    expect(run("weather-stories.yml", "Get the published stories").status).toBe(0);
    writeFileSync(path.join(dir, "tmp/stories-data/stories.json"), '{"stories":[1]}\n');
    writeFileSync(path.join(dir, "tmp/stories-pictures/new.webp"), "x");
    expect(run("weather-stories.yml", "Publish", "tmp", { LOST_WHEN })).toMatchObject({ status: 0 });
    expect(served("stories-pictures")).toContain("new.webp");
    expect(git(path.join(dir, "origin.git"), "show", "stories-data:stories.json")).toContain("[1]");
  });
});
