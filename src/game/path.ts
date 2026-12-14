// A* on a room's tile grid (4-neighbour, unit cost). Pure, deterministic.
export type Tile = { x: number; y: number };

export const key = (t: Tile) => `${t.x},${t.y}`;

/**
 * Path from `start` to `goal`, excluding `start`, including `goal`.
 * Returns [] when start === goal or the goal is unreachable/blocked.
 */
export function findPath(
  start: Tile,
  goal: Tile,
  blocked: ReadonlySet<string>,
  w: number,
  h: number,
): Tile[] {
  const inside = (t: Tile) => t.x >= 0 && t.y >= 0 && t.x < w && t.y < h;
  if (!inside(goal) || blocked.has(key(goal))) return [];
  if (start.x === goal.x && start.y === goal.y) return [];
  const hdist = (t: Tile) => Math.abs(t.x - goal.x) + Math.abs(t.y - goal.y);
  const open: { t: Tile; f: number; g: number; n: number }[] = [
    { t: start, f: hdist(start), g: 0, n: 0 },
  ];
  const came = new Map<string, string>();
  const gScore = new Map<string, number>([[key(start), 0]]);
  let seq = 1;
  while (open.length) {
    // small grids: linear scan is fine; tie-break on insertion order for determinism
    let bi = 0;
    for (let i = 1; i < open.length; i++)
      if (open[i].f < open[bi].f || (open[i].f === open[bi].f && open[i].n < open[bi].n)) bi = i;
    const cur = open.splice(bi, 1)[0];
    const ck = key(cur.t);
    if (cur.t.x === goal.x && cur.t.y === goal.y) {
      const out: Tile[] = [];
      let k: string | undefined = ck;
      while (k && k !== key(start)) {
        const [x, y] = k.split(",").map(Number);
        out.push({ x, y });
        k = came.get(k);
      }
      return out.reverse();
    }
    if (cur.g > (gScore.get(ck) ?? Infinity)) continue;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nt = { x: cur.t.x + dx, y: cur.t.y + dy };
      const nk = key(nt);
      if (!inside(nt) || blocked.has(nk)) continue;
      const g = cur.g + 1;
      if (g >= (gScore.get(nk) ?? Infinity)) continue;
      gScore.set(nk, g);
      came.set(nk, ck);
      open.push({ t: nt, f: g + hdist(nt), g, n: seq++ });
    }
  }
  return [];
}

/** Nearest walkable tile to `from` (BFS) that is not in `taken`. */
export function nearestFree(
  from: Tile,
  blocked: ReadonlySet<string>,
  taken: ReadonlySet<string>,
  w: number,
  h: number,
): Tile | null {
  const seen = new Set([key(from)]);
  const q = [from];
  while (q.length) {
    const t = q.shift()!;
    if (!blocked.has(key(t)) && !taken.has(key(t))) return t;
    for (const [dx, dy] of [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
    ]) {
      const n = { x: t.x + dx, y: t.y + dy };
      if (n.x < 0 || n.y < 0 || n.x >= w || n.y >= h || seen.has(key(n))) continue;
      seen.add(key(n));
      q.push(n);
    }
  }
  return null;
}
