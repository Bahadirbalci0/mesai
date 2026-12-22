import palette from "../assets/palette.json";

const hex = (s: string) => parseInt(s.slice(1), 16);

/** Endesga 32, by index. Every placeholder colour must come from here. */
export const P = palette.colors.map(hex);

export const C = {
  rust: P[0],
  orange: P[1],
  sand: P[2],
  tan: P[3],
  wood: P[4],
  woodDark: P[5],
  outline: P[6],
  red: P[8],
  amber: P[10],
  yellow: P[11],
  green: P[12],
  greenDark: P[13],
  forest: P[14],
  deepTeal: P[15],
  blue: P[16],
  sky: P[17],
  cyan: P[18],
  white: P[19],
  silver: P[20],
  steel: P[21],
  slate: P[22],
  navy: P[23],
  ink: P[24],
  night: P[25],
  plum: P[27],
  pink: P[28],
  skin: P[30],
  skinDark: P[31],
} as const;

/** Stable colour pick from a string (rooms, skills). */
export function hashColor(s: string, choices: readonly number[] = P.slice(0, 19)): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return choices[(h >>> 0) % choices.length];
}
