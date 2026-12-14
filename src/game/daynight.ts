// Day/night tint from the real clock (§5.3). Returns a palette-neutral multiply tint.
const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
const mix = (c1: number, c2: number, t: number) =>
  (lerp(c1 >> 16, c2 >> 16, t) << 16) |
  (lerp((c1 >> 8) & 255, (c2 >> 8) & 255, t) << 8) |
  lerp(c1 & 255, c2 & 255, t);

const DAY = 0xffffff;
const DUSK = 0xffd9b0;
const NIGHT = 0x8a90c8;

/** 0 = full day, 1 = full night. */
export function nightFactor(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 8 && h < 18) return 0;
  if (h >= 21 || h < 5) return 1;
  if (h >= 18) return (h - 18) / 3; // dusk 18–21
  return 1 - (h - 5) / 3; // dawn 5–8
}

export function ambientTint(hour: number): number {
  const n = nightFactor(hour);
  return n < 0.5 ? mix(DAY, DUSK, n * 2) : mix(DUSK, NIGHT, (n - 0.5) * 2);
}

/** Empty rooms at night have their lights off. */
export function roomLightsOn(hour: number, activeSessions: number): boolean {
  return activeSessions > 0 || nightFactor(hour) < 1;
}
