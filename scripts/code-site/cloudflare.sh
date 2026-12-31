#!/usr/bin/env bash
# Makes the code pages (/code/) while Cloudflare Pages builds the website: its build command runs this in the folder website/.
# Nothing it makes is committed.
#
# The website never waits for the code pages: a warning or the page for when our server is down (lifeboat) has to get out. So when
# making them fails or takes too long,
#   - and the website itself is another than the one that's up, it goes out with a plain /code/ in their place (while-away/);
#   - and only the code pages would have changed, the build fails, and everything of before stays up.
# Which of the two it is, the live site says: /code/website.txt has git's checksum of the folder website/ it was made from.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
cd "$root"
OUT=$root/website/code
REPO=${CODE_REPO:-https://github.com/KingCreeper531/StormCentral.git}
LIVE=${CODE_LIVE:-https://www.stormcentralwx.com/code/website.txt}
LONGEST=${CODE_LONGEST:-240}
site=$(git rev-parse HEAD:website)

pages() {
  if [ -z "$site" ]; then
    echo "Git gives no answer here, so the code pages can't be made."
    return 1
  fi
  # Cloudflare's copy may have only the newest change; the pages show all of them.
  if [ "$(git rev-parse --is-shallow-repository)" != false ]; then
    for wait in 0 5 15; do
      sleep "$wait"
      timeout 60 git fetch -q --unshallow "$REPO" "$(git rev-parse HEAD)" && break
    done
  fi
  if [ "$(git rev-parse --is-shallow-repository)" != false ]; then
    echo "Couldn't get the whole history from GitHub: the code pages would be missing changes."
    return 1
  fi
  timeout "$LONGEST" node "$here/build.mjs"
}

if pages; then
  echo "$site" >"$OUT/website.txt"
  exit 0
fi

echo "THE CODE PAGES COULDN'T BE MADE. Why is written above."
rm -rf "$OUT"
live=$(curl -fsS -m 15 "$LIVE" 2>/dev/null | tr -cd '0-9a-f' | head -c 64)
# Without a checksum of our own (git gave no answer) nothing is "the same": two empty answers would hold the website back.
if [ -n "$site" ] && [ "$live" = "$site" ]; then
  echo "The website itself hasn't changed, so this build fails and everything of before stays up, the code pages too."
  exit 1
fi
echo "The website has changed (or what is up can't be told), so it goes out, with a plain page in place of the code pages."
cp -R "$here/while-away" "$OUT"
# Its own website.txt says "none", so the next build knows that this one is to be replaced. (A missing file wouldn't do: Cloudflare may
# answer with the one of an earlier version for a week.)
exit 0
