import { useQueryClient } from "@tanstack/react-query";
import { forgetWay } from "@/lib/sign-in-way";
import { qk } from "./queries";

/** Signs out. False when our server didn't: saying otherwise would leave the account open on a shared computer. */
export function useSignOut(): () => Promise<boolean> {
  const qc = useQueryClient();
  return async () => {
    forgetWay();
    const ok = await fetch("/api/auth/logout", { method: "POST" }).then(
      (r) => r.ok,
      () => false,
    );
    if (!ok) return false;
    qc.setQueryData(qk.session, null);
    // The next one to sign in here mustn't see whose account it was before.
    qc.removeQueries({ queryKey: ["account"] });
    // Members-only map layers go with the session.
    void qc.resetQueries({ queryKey: qk.chasers });
    void qc.resetQueries({ queryKey: qk.spotterWarnings });
    void qc.invalidateQueries({ queryKey: ["posts"] });
    return true;
  };
}
