#!/usr/bin/env bash
# Reads lines aloud on this computer, for when Microsoft's voice service has no voice free (shorts/voice.ts):
#   bash scripts/offline-voice.sh folder < lines.txt    one line of text each, into folder/0.wav, 1.wav...
#   bash scripts/offline-voice.sh                       only gets the voice ready
# The voice is Kokoro (Apache 2.0), downloaded the first time (about 340 MB, plus 60 MB of Python packages). Everything
# is checked against the checksums here and in offline-voice.txt: a file that changed isn't used.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
dir=${OFFLINE_VOICE_DIR:-${RUNNER_TEMP:-/tmp}/offline-voice}
files=${OFFLINE_VOICE_FILES:-https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0}

mkdir -p "$dir"
# Breaking news gets it ready ahead of time: a second start waits for the first one's downloads.
exec 9>"$dir/lock"
flock 9
if [ ! -f "$dir/ready" ]; then
  echo "Getting the backup voice" >&2
  for f in kokoro-v1.0.onnx voices-v1.0.bin; do curl -fsSL --retry 3 --retry-all-errors -m 400 -o "$dir/$f" "$files/$f"; done
  (cd "$dir" && sha256sum --check --quiet >&2) <<'SUMS'
7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5  kokoro-v1.0.onnx
bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d  voices-v1.0.bin
SUMS
  python3 -m venv "$dir/venv"
  "$dir/venv/bin/pip" install -q --disable-pip-version-check --only-binary :all: --require-hashes -r "$here/offline-voice.txt"
  touch "$dir/ready"
fi
flock -u 9
[ $# -gt 0 ] || exit 0

"$dir/venv/bin/python" "$here/offline-voice.py" "$dir" "$1"
