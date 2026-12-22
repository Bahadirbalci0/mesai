import { describe, expect, it } from "vitest";
import atlas from "../assets/sprites/atlas.json";
import chars from "../assets/sprites/chars.json";
import { lobbyDecor } from "./building";
import { FRAMES } from "./characterArt";
import { ROOM_PROPS, STATIONS } from "./room";

const A = (atlas as unknown as { frames: Record<string, number[]> }).frames;
const CH = (chars as unknown as { frames: Record<string, number[]> }).frames;

describe("sprite atlas (Faz 10)", () => {
  it("has every station, room, tile, decor and prop frame the scene draws", () => {
    const need = [
      ...STATIONS.map((s) => `st_${s.kind}_0`),
      "room_shell",
      ...[1, 2, 3].map((i) => `room_shell_${i}`),
      ...ROOM_PROPS.map((p) => p.name),
      "chair_seat",
      "chair_back",
      "tile_corridor",
      "tile_lobby",
      "tile_lobby2",
      "news_stand",
      "trophy_case",
      "basket",
      "paper",
      "heart",
      "cup",
      ...[0, 1, 2, 3, 5].map((l) => `bin_${l}`),
      ...[0, 1, 2, 3].flatMap((i) => [`bell_${i}`, `confetti_${i}`]),
      "rocket_0",
      "rocket_1",
      ...lobbyDecor(60).map((d) => d.name),
    ];
    for (const n of need) expect(A[n], n).toBeDefined();
  });

  it("has every cat animation frame", () => {
    const cat = { walk: 4, sit: 2, sleep: 2, hide: 2, jump: 2, rub: 2, puff: 2, purr: 2 };
    for (const [a, n] of Object.entries(cat))
      for (let i = 0; i < n; i++) expect(A[`cat_${a}_${i}`], `cat_${a}_${i}`).toBeDefined();
  });

  it("has every character and subagent frame, front and back, in every style", () => {
    for (const [anim, n] of Object.entries(FRAMES))
      for (let i = 0; i < n; i++)
        for (const side of ["front", "back"])
          for (const who of ["char", "sub"])
            for (const style of ["", "1/", "2/", "3/", "4/", "5/"]) {
              const n = `${style}${who}_${anim}_${side}_${i}`;
              expect(CH[n], n).toBeDefined();
            }
  });

  it("pivots are integers inside the frame's neighbourhood", () => {
    for (const [n, [, , w, h, px, py]] of Object.entries({ ...A, ...CH })) {
      expect(Number.isInteger(px) && Number.isInteger(py), n).toBe(true);
      expect(Math.abs(px) <= w + 64 && Math.abs(py) <= h + 64, n).toBe(true);
    }
  });
});
