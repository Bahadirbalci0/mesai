"""Builds the built-in sound packs (§5.7.11) as small 8-bit WAV files.

A tiny sfxr-style synthesizer (square / triangle / sine / noise, pitch slide, ADSR, arpeggio),
so the packs are reproducible from this file with no external tool or download:
    python scripts/gen_sounds.py
"""
import math
import random
import struct
import wave
from pathlib import Path

RATE = 22050
OUT = Path(__file__).resolve().parent.parent / "src" / "assets" / "sounds"


def wavef(kind, phase, rng):
    p = phase % 1.0
    if kind == "square":
        return 1.0 if p < 0.5 else -1.0
    if kind == "pulse":
        return 1.0 if p < 0.25 else -1.0
    if kind == "triangle":
        return 4 * p - 1 if p < 0.5 else 3 - 4 * p
    if kind == "saw":
        return 2 * p - 1
    if kind == "noise":
        return rng.uniform(-1, 1)
    return math.sin(2 * math.pi * p)


def tone(kind, f0, f1=None, dur=0.15, attack=0.005, decay=None, vol=0.5, vib=0.0, seed=1):
    """One note: frequency slides f0 → f1, linear attack, exponential-ish decay."""
    f1 = f0 if f1 is None else f1
    decay = dur if decay is None else decay
    rng = random.Random(seed)
    n = int(RATE * dur)
    out, phase, held = [], 0.0, 0.0
    for i in range(n):
        t = i / RATE
        f = f0 + (f1 - f0) * (i / max(1, n - 1))
        if vib:
            f *= 1 + vib * math.sin(2 * math.pi * 6 * t)
        phase += f / RATE
        if kind == "noise":
            # sample-and-hold noise pitched by f
            if int(phase * 2) != int((phase - f / RATE) * 2):
                held = rng.uniform(-1, 1)
            s = held
        else:
            s = wavef(kind, phase, rng)
        env = min(1.0, t / attack) if attack > 0 else 1.0
        env *= max(0.0, 1 - max(0.0, t - attack) / decay) ** 2
        out.append(s * env * vol)
    return out


def seq(*parts, gap=0.0):
    out = []
    for p in parts:
        out += p + [0.0] * int(RATE * gap)
    return out


def mix(*parts):
    n = max(len(p) for p in parts)
    return [sum(p[i] for p in parts if i < len(p)) for i in range(n)]


def save(pack, name, samples):
    d = OUT / pack
    d.mkdir(parents=True, exist_ok=True)
    with wave.open(str(d / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(1)
        w.setframerate(RATE)
        w.writeframes(bytes(max(0, min(255, int(128 + 120 * s))) for s in samples))


def klasik():
    k = "square"
    return {
        "tool_start": tone(k, 660, 880, 0.05, vol=0.25),
        "tool_ok": seq(tone(k, 880, dur=0.05, vol=0.25), tone(k, 1320, dur=0.07, vol=0.25)),
        "tool_fail": tone(k, 300, 120, 0.25, vol=0.35),
        "permission": seq(tone(k, 988, dur=0.09, vol=0.35), tone(k, 1319, dur=0.16, vol=0.35), gap=0.03),
        "done": seq(*(tone(k, f, dur=0.07, vol=0.3) for f in (523, 659, 784))),
        "commit": seq(tone("pulse", 1047, dur=0.06, vol=0.3), tone("pulse", 1568, dur=0.2, vol=0.3)),
        "push": tone(k, 200, 1200, 0.45, vol=0.25),
        "subagent_in": tone(k, 400, 800, 0.12, vol=0.25),
        "subagent_out": tone(k, 800, 400, 0.12, vol=0.25),
        "achievement": seq(*(tone(k, f, dur=0.08, vol=0.3) for f in (523, 659, 784, 1047)), tone(k, 1047, dur=0.25, vol=0.3)),
        "phase_done": seq(*(tone(k, f, dur=0.1, vol=0.3) for f in (392, 523, 659, 784, 1047)), tone(k, 1047, dur=0.4, vol=0.3)),
        "cat": tone("pulse", 700, 1000, 0.08, vol=0.2) + tone("pulse", 1000, 600, 0.16, vol=0.2),
    }


def yumusak():
    k = "sine"
    return {
        "tool_start": tone(k, 520, 600, 0.06, vol=0.3),
        "tool_ok": tone(k, 784, dur=0.18, attack=0.01, vol=0.35),
        "tool_fail": tone(k, 330, 260, 0.3, attack=0.02, vol=0.4),
        "permission": seq(tone(k, 659, dur=0.25, attack=0.01, vol=0.5), tone(k, 880, dur=0.35, attack=0.01, vol=0.5)),
        "done": mix(tone(k, 523, dur=0.6, attack=0.02, vol=0.25), tone(k, 784, dur=0.6, attack=0.02, vol=0.2)),
        "commit": mix(tone(k, 1319, dur=0.8, vol=0.3), tone(k, 2637, dur=0.4, vol=0.1)),
        "push": tone(k, 300, 900, 0.6, attack=0.05, vol=0.3),
        "subagent_in": tone(k, 600, 750, 0.15, attack=0.02, vol=0.3),
        "subagent_out": tone(k, 750, 600, 0.15, attack=0.02, vol=0.3),
        "achievement": seq(*(tone(k, f, dur=0.15, attack=0.01, vol=0.35) for f in (659, 784, 988, 1319))),
        "phase_done": seq(*(tone(k, f, dur=0.18, attack=0.01, vol=0.35) for f in (523, 659, 784, 1047)), tone(k, 1047, dur=0.6, vol=0.35)),
        "cat": tone(k, 500, 900, 0.12, vib=0.05, vol=0.3) + tone(k, 900, 550, 0.22, vib=0.05, vol=0.3),
    }


def retro_ofis():
    return {
        # typewriter key, carriage bell, desk phone, stapler…
        "tool_start": tone("noise", 3000, dur=0.03, vol=0.3),
        "tool_ok": seq(tone("noise", 2500, dur=0.025, vol=0.3), tone("noise", 3500, dur=0.025, vol=0.3), gap=0.04),
        "tool_fail": tone("saw", 140, 90, 0.3, vol=0.3),
        "permission": seq(*(mix(tone("square", 440, dur=0.05, vol=0.2), tone("square", 480, dur=0.05, vol=0.2)) for _ in range(6)), gap=0.02),
        "done": mix(tone("sine", 2093, dur=0.7, vol=0.3), tone("sine", 4186, dur=0.3, vol=0.1)),
        "commit": seq(tone("noise", 800, dur=0.05, vol=0.4), tone("noise", 400, dur=0.08, vol=0.35)),
        "push": tone("noise", 300, 3000, 0.5, attack=0.05, vol=0.3),
        "subagent_in": tone("triangle", 330, 494, 0.12, vol=0.35),
        "subagent_out": tone("triangle", 494, 330, 0.12, vol=0.35),
        "achievement": seq(*(tone("triangle", f, dur=0.09, vol=0.4) for f in (784, 988, 1175, 1568))),
        "phase_done": seq(mix(tone("sine", 2093, dur=0.6, vol=0.3)), *(tone("triangle", f, dur=0.1, vol=0.35) for f in (523, 659, 784, 1047))),
        "cat": tone("triangle", 600, 950, 0.1, vib=0.04, vol=0.3) + tone("triangle", 950, 500, 0.2, vib=0.04, vol=0.3),
    }


if __name__ == "__main__":
    for pack, fn in (("klasik", klasik), ("yumusak", yumusak), ("retro", retro_ofis)):
        for name, s in fn().items():
            save(pack, name, s)
    # "Sessiz" has no files: a missing file plays nothing
    (OUT / "sessiz").mkdir(parents=True, exist_ok=True)
    (OUT / "sessiz" / ".gitkeep").write_text("")
    print("ok", sum(1 for _ in OUT.rglob("*.wav")), "files")
