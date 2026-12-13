/*
 * A small voxel-based 3D bin packing heuristic for the hero animation.
 *
 * Boxes are sorted largest first and each is put in the lowest, back-most,
 * left-most position where it fits (any of its six rotations) and stands on
 * something solid. Placements come back in loading order: bottom layer first,
 * so each box can drop straight down into its slot.
 */

const DIMENSIONS = [1, 1, 2, 2, 2, 3];

function rotations(a, b, c) {
  const all = [[a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]];
  const seen = new Set();
  return all.filter((r) => {
    const key = r.join('x');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Packs boxes worth about `load` (0..1) of the container volume. */
export function pack(W, H, D, load = 0.85, random = Math.random) {
  const grid = new Uint8Array(W * H * D);
  const at = (x, y, z) => (y * D + z) * W + x;
  const pick = () => DIMENSIONS[Math.floor(random() * DIMENSIONS.length)];

  const candidates = [];
  let offered = 0;
  while (offered < W * H * D * load) {
    const box = [pick(), pick(), pick()];
    candidates.push(box);
    offered += box[0] * box[1] * box[2];
  }
  candidates.sort((p, q) => q[0] * q[1] * q[2] - p[0] * p[1] * p[2]);

  const isFree = (x, y, z, w, h, d) => {
    for (let j = y; j < y + h; j++)
      for (let k = z; k < z + d; k++)
        for (let i = x; i < x + w; i++) if (grid[at(i, j, k)]) return false;
    return true;
  };

  const isSupported = (x, y, z, w, d) => {
    if (y === 0) return true;
    let solid = 0;
    for (let k = z; k < z + d; k++)
      for (let i = x; i < x + w; i++) if (grid[at(i, y - 1, k)]) solid++;
    return solid >= w * d * 0.75;
  };

  const placed = [];
  for (const [a, b, c] of candidates) {
    let best = null;
    for (const [w, h, d] of rotations(a, b, c)) {
      if (w > W || h > H || d > D) continue;
      search: for (let y = 0; y <= H - h; y++)
        for (let z = 0; z <= D - d; z++)
          for (let x = 0; x <= W - w; x++) {
            if (isFree(x, y, z, w, h, d) && isSupported(x, y, z, w, d)) {
              const score = ((y * D + z) * W + x) * 8 + h;
              if (!best || score < best.score) best = { x, y, z, w, h, d, score };
              break search;
            }
          }
    }
    if (!best) continue;
    const { x, y, z, w, h, d } = best;
    for (let j = y; j < y + h; j++)
      for (let k = z; k < z + d; k++)
        for (let i = x; i < x + w; i++) grid[at(i, j, k)] = 1;
    placed.push({ x, y, z, w, h, d });
  }

  placed.sort((p, q) => p.y - q.y || p.z - q.z || p.x - q.x);
  return placed;
}
