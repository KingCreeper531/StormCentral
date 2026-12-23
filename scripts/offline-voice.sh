#!/usr/bin/env bash
# Reads a line aloud on this computer, for when Microsoft's voice service has no voice free (shorts/voice.ts):
#   bash scripts/offline-voice.sh "The line." out.wav
# The voice is Kokoro (Apache 2.0, about 340 MB), downloaded the first time it's needed.
set -euo pipefail
dir=${OFFLINE_VOICE_DIR:-${RUNNER_TEMP:-/tmp}/offline-voice}
files=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0

if [ ! -f "$dir/ready" ]; then
  echo "Getting the backup voice" >&2
  mkdir -p "$dir"
  python3 -m venv "$dir/venv"
  "$dir/venv/bin/pip" install -q --disable-pip-version-check kokoro-onnx==0.6.1
  for f in kokoro-v1.0.onnx voices-v1.0.bin; do curl -fsSL --retry 3 -m 400 -o "$dir/$f" "$files/$f"; done
  sha256sum "$dir"/kokoro-v1.0.onnx "$dir"/voices-v1.0.bin >&2
  touch "$dir/ready"
fi

"$dir/venv/bin/python" - "$dir" "$1" "$2" <<'PY'
import sys, wave
import numpy as np
from kokoro_onnx import Kokoro

folder, text, out = sys.argv[1:]
sound, rate = Kokoro(f"{folder}/kokoro-v1.0.onnx", f"{folder}/voices-v1.0.bin").create(text, voice="am_michael", speed=1.05, lang="en-us")
with wave.open(out, "wb") as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(rate)
    w.writeframes((np.clip(sound, -1, 1) * 32767).astype("<i2").tobytes())
PY
