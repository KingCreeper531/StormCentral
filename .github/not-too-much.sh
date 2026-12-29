#!/usr/bin/env bash
# Stops a push with build output in it before anything is built: a new or changed file over 5 MB, or more than 500 new files.
#   not-too-much.sh <commit before, or none> <commit>
set -euo pipefail
before=${1:-} after=${2:-HEAD}
# Only on GitHub's own checkout of one commit: in somebody's clone --depth would cut the history off.
if [ -n "${GITHUB_ACTIONS:-}" ]; then
  # A new branch has no commit before: then it's held against main.
  if [[ ! "$before" =~ [1-9a-f] ]] || ! git fetch -q --depth=1 origin "$before" 2>/dev/null; then git fetch -q --depth=1 origin main; before=FETCH_HEAD; fi
fi
new=$(git diff --no-renames --diff-filter=A --name-only "$before" "$after" | wc -l)
large=$(git diff --no-renames --diff-filter=AM --name-only -z "$before" "$after" | xargs -0 -r git ls-tree -r -l "$after" -- | awk '$4 > 5242880 { print $4, $5 }')
echo "$new new files${large:+, too large: $large}"
if [ "$new" -gt 500 ] || [ -n "$large" ]; then echo "::error::Too much for one push: $new new files${large:+; over 5 MB: ${large//$'\n'/, }}"; exit 1; fi
