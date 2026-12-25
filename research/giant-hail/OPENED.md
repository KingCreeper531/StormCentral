# The closed days are open

Opened once, 2026-12-25, with the rules of commit e3e32505 (`PLAN.md`, "The final rules (second version)").

- **The fresh reader** read e5b28a3c and agreed, once three points were changed. They are in e3e32505.
- **The session that leads the six questions** agreed to e5b28a3c with those three points.

From here on no rule, no sign and no choice of storms changes. If a program breaks, only the break is mended, and it's written down here.

## Mended after opening
No program had to be mended. One line of `closed.sh` went in with the opening itself, after e3e32505 and before the run: `set -eo pipefail` instead of `set -e`, so that a failing step stops the run. It changes no number.
