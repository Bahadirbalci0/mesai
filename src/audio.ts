// Tiny synthesized sounds (no files, no network): desk bell for a commit, whoosh for a push.
import { getPref } from "./prefs";

let ctx: AudioContext | null = null;
let enabled = true;
void getPref("ui_sound", "1").then((v) => (enabled = v !== "0"));

export function setSoundEnabled(on: boolean) {
  enabled = on;
}

function audio(): AudioContext | null {
  if (!enabled || typeof AudioContext === "undefined") return null;
  ctx ??= new AudioContext();
  return ctx;
}

function tone(freq: number, start: number, dur: number, gain: number, type: OscillatorType) {
  const a = audio();
  if (!a) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = freq;
  const t = a.currentTime + start;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export function playBell() {
  tone(1318.5, 0, 0.9, 0.12, "sine");
  tone(2637, 0, 0.5, 0.04, "sine");
  tone(1318.5, 0.18, 0.7, 0.08, "sine");
}

export function playRocket() {
  const a = audio();
  if (!a) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = "sawtooth";
  const t = a.currentTime;
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(880, t + 1.1);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.05, t + 0.1);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + 1.3);
}

export function playFanfare() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.12, 0.35, 0.07, "square"));
}
