#!/usr/bin/env bash
# Makes the code pages (/code/) while Cloudflare Pages builds the website. Its build command is
#   if [ -f build-code.sh ]; then bash build-code.sh; fi
# and it runs in this folder. Nothing it makes is committed. When it fails, the build fails, and the website of before stays up.
set -euo pipefail
cd "$(dirname "$0")/.."

REPO=https://github.com/KingCreeper531/StormCentral.git
# Cloudflare's copy has only the newest change; the pages show all of them.
if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
  for wait in 0 5 20; do
    sleep "$wait"
    if git fetch -q --unshallow "$REPO" "$(git rev-parse HEAD)"; then break; fi
  done
fi
if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
  echo "Couldn't get the whole history from GitHub, so the code pages would be missing changes." >&2
  exit 1
fi
node scripts/code-site/build.mjs
