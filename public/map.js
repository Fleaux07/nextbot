// Map partagée entre le serveur (bots, tirs) et le client (affichage, collisions).
// '#' = mur, 'c' = caisse (on peut sauter dessus), '.' = sol
// 'B' = mur de l'immeuble, 'i' = intérieur de l'immeuble (et ses portes)
export const CELL = 4;
export const WALL_H = 6;
export const CRATE_H = 1.4;
export const BUILDING_H = 23.1;
export const CEILING = 5.5; // plafond du rez-de-chaussée : au-dessus, l'immeuble est plein

export const GRID = [
  '##############################',
  '#............................#',
  '#.####.......c......####.....#',
  '#.#......##......##....#..#..#',
  '#.#..c...#........#....#..#..#',
  '#.#......#..c.....#.......#..#',
  '#.##.##..#........#..###..#..#',
  '#........................c...#',
  '#..c.........................#',
  '#............................#',
  '#.###..#..............#..###.#',
  '#.#....#..BBBBiiBBBB..#....#.#',
  '#.#....#..BiiiiiiiiB..#..c.#.#',
  '#.#..c.#..BiiBBiiBiB..#....#.#',
  '#.........iiiBiiiiii.........#',
  '#.........iiiiiiBiii.........#',
  '#.#....#..BiBiiBBiiB..#....#.#',
  '#.#.c..#..BiiiiiiiiB..#....#.#',
  '#.#....#..BBBBiiBBBB..#..c.#.#',
  '#.###..#..............#..###.#',
  '#............................#',
  '#...c....................c...#',
  '#.....##..........####....#..#',
  '#..#..#...c...#......#....#..#',
  '#..#..#.......#......#....#..#',
  '#..#......###.#...c.......##.#',
  '#..####...#........#..#......#',
  '#.........#........#..###....#',
  '#............................#',
  '##############################',
];

export const ROWS = GRID.length;
export const COLS = GRID[0].length;
export const SIZE_X = COLS * CELL;
export const SIZE_Z = ROWS * CELL;

export const toCell = (v) => Math.floor(v / CELL);
export const center = (c) => (c + 0.5) * CELL;
export const cellAt = (cx, cz) => GRID[cz]?.[cx] ?? '#';
export const isWall = (cx, cz) => '#B'.includes(cellAt(cx, cz));

const HEIGHTS = { '#': WALL_H, B: BUILDING_H, c: CRATE_H };
export const heightAt = (cx, cz) => HEIGHTS[cellAt(cx, cz)] ?? 0;

// Vrai si le point est dans un mur, une caisse ou les étages de l'immeuble.
export function solid(x, y, z) {
  const cx = toCell(x), cz = toCell(z);
  return y < heightAt(cx, cz) || (cellAt(cx, cz) === 'i' && y > CEILING && y < BUILDING_H);
}

// Emprise de l'immeuble, en unités du monde.
const built = GRID.flatMap((row, z) => [...row].flatMap((c, x) => ('Bi'.includes(c) ? [[x, z]] : [])));
const xs = built.map((b) => b[0]), zs = built.map((b) => b[1]);
export const BUILDING = {
  x0: Math.min(...xs) * CELL, x1: (Math.max(...xs) + 1) * CELL,
  z0: Math.min(...zs) * CELL, z1: (Math.max(...zs) + 1) * CELL,
};
