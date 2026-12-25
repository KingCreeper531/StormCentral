#!/usr/bin/env bash
# Runs a command, up to four times while it fails: GitHub not answering for a moment is no reason for a failed job.
#   bash scripts/try-again.sh git push origin outlook-data
# Ends as the command ended the last time. 2 counts as an answer: that's how `git ls-remote --exit-code` says there's
# no such branch, while git's own trouble is 128.
for wait in ${TRY_AGAIN_WAITS:-10 30 60} last; do
  "$@"
  code=$?
  if [ "$code" = 0 ] || [ "$code" = 2 ] || [ "$wait" = last ]; then exit "$code"; fi
  echo "::warning::\"$1 $2\" failed ($code); trying again in $wait seconds."  >&2
  sleep "$wait"
done
