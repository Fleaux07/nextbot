// Map partagée entre le serveur (déplacement des bots) et le client (affichage, collisions).
// '#' = mur, 'c' = caisse (on peut sauter dessus), '.' = sol
export const CELL = 4;
export const WALL_H = 6;
export const CRATE_H = 1.4;

export const GRID = [
  '########################',
  '#......................#',
  '#.####.....c....##.##..#',
  '#.#..........#..#...#..#',
  '#.#..c.##....#......#..#',
  '#.#....##....#..#...#..#',
  '#.##.#.......#..##.##..#',
  '#......c...............#',
  '#..........#....c......#',
  '#.###..##..#..####..#..#',
  '#...#..#.......#....#..#',
  '#...#..#..cc...#..c.#..#',
  '#.c.......cc........#..#',
  '#...#..#.......#.......#',
  '#.###..##..##.##..c....#',
  '#.......c..............#',
  '#...#.........#..####..#',
  '#.c.#..####...#.....#..#',
  '#...#..#......#..c..#..#',
  '#......#..c.........#..#',
  '#.###..#..#####..####..#',
  '#.........#............#',
  '#.............c........#',
  '########################',
];

export const ROWS = GRID.length;
export const COLS = GRID[0].length;
export const SIZE_X = COLS * CELL;
export const SIZE_Z = ROWS * CELL;

export const toCell = (v) => Math.floor(v / CELL);
export const center = (c) => (c + 0.5) * CELL;
export const cellAt = (cx, cz) => GRID[cz]?.[cx] ?? '#';
export const isWall = (cx, cz) => cellAt(cx, cz) === '#';

export function heightAt(cx, cz) {
  const c = cellAt(cx, cz);
  return c === '#' ? WALL_H : c === 'c' ? CRATE_H : 0;
}
