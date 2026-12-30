import "server-only";
import { fork, type ChildProcess } from "node:child_process";
import { setPriority } from "node:os";

/** So much later than the app's own work gets the processor (`nice`): the US's and Canada's warnings never wait behind it. */
const NICE = 10;

/** It's asked to end, so that it can still write what it has; a second later it ends anyway. */
function end(child: ChildProcess) {
  child.kill("SIGTERM");
  const timer = setTimeout(() => child.kill("SIGKILL"), 1_000);
  timer.unref();
  child.once("exit", () => clearTimeout(timer));
}

/**
 * A process beside the app that answers one question at a time, and whatever happens to it stays there: an error, an end,
 * too much memory or no answer in time is a failed question, and the next one gets a new process. Not a thread of the
 * app: Node's limit on a thread's memory didn't hold when it was tried (4 GB with a limit of 32 MB), and this one's does.
 */
export function keptHelper(file: string, megabytes: number, patienceMs: number) {
  let now: ChildProcess | null = null;
  const helper = (): ChildProcess => {
    if (now) return now;
    // Without the app's settings: its keys are none of this one's business.
    const env = Object.fromEntries(["HTTPS_PROXY", "NO_PROXY", "NODE_USE_ENV_PROXY", "NODE_EXTRA_CA_CERTS"].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : []))) as unknown as NodeJS.ProcessEnv;
    const child = fork(file, { execArgv: [`--max-old-space-size=${megabytes}`], env, serialization: "advanced", stdio: ["ignore", "ignore", "ignore", "ipc"] });
    // These stay for as long as it lives: an error that nobody hears ends the whole app.
    const over = () => {
      if (now === child) now = null;
    };
    child.on("error", over);
    child.on("exit", over);
    // Never what keeps the app from ending; it ends itself when the app is gone (./worker).
    child.unref();
    child.channel?.unref();
    try {
      if (child.pid) setPriority(child.pid, NICE);
    } catch {
      /* already gone, or not allowed here */
    }
    return (now = child);
  };
  return {
    ask<Q extends object | string, A>(question: Q): Promise<A> {
      const child = helper();
      return new Promise<A>((resolve, reject) => {
        const answered = (a: unknown) => done(() => resolve(a as A));
        const failed = (err: Error) => done(() => reject(err));
        const ended = (code: number | null, signal: string | null) => failed(new Error(`ended (${code ?? signal})`));
        const timer = setTimeout(() => {
          if (now === child) now = null;
          failed(new Error("took too long"));
          end(child);
        }, patienceMs);
        function done(run: () => void) {
          clearTimeout(timer);
          child.off("message", answered).off("error", failed).off("exit", ended);
          run();
        }
        child.on("message", answered).on("error", failed).on("exit", ended);
        child.send(question, (err) => err && failed(err));
      });
    },
    stop() {
      if (now) end(now);
      now = null;
    },
  };
}
