# Reads the lines on stdin aloud into <out>/0.wav, 1.wav... (offline-voice.sh gets everything this needs into <voice>).
import re
import sys
import wave
import numpy as np
from kokoro_onnx import Kokoro


def clock(time):
    """7:45 as "7 45", 7:05 as "7 oh 5" and 7:00 as "7": Kokoro stops at a colon."""
    hour, minute = time[1], time[2]
    return hour if minute == "00" else f"{hour} oh {minute[1]}" if minute[0] == "0" else f"{hour} {minute}"


voice, out = sys.argv[1:]
kokoro = Kokoro(f"{voice}/kokoro-v1.0.onnx", f"{voice}/voices-v1.0.bin")
for i, line in enumerate(sys.stdin.buffer.read().decode("utf-8").splitlines()):
    line = re.sub(r"\b(\d{1,2}):(\d\d)\b", clock, line)
    # Of its voices the nearest to Andrew's in pitch and tone, at his pace (3 words a second).
    sound, rate = kokoro.create(line, voice="am_michael", speed=1.19, lang="en-us")
    with wave.open(f"{out}/{i}.wav", "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes((np.clip(sound, -1, 1) * 32767).astype("<i2").tobytes())
