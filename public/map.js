// Map partagée entre le serveur (bots, tirs) et le client (affichage, collisions).
// '#' = mur, 'c' = caisse (on peut sauter dessus), '.' = sol
// 'B' = mur de l'immeuble, 'i' = intérieur de l'immeuble (et ses portes), 's' = escalier
// La grille décrit le rez-de-chaussée ; les étages de l'immeuble sont construits plus bas.
// 'K' = kebab et sa terrasse (plan détaillé dans kebab-plan.js)
import { kebabBoxes } from './kebab-plan.js';

export const CELL = 4;
export const WALL_H = 6;
export const CRATE_H = 1.4;
export const HEAP_H = 1.2; // tas de débris de l'immeuble
export const FLOORS = [0, 5.5, 9.9, 14.3, 18.7, 23.1]; // hauteur de chaque étage, le dernier est le toit
export const BUILDING_H = FLOORS.at(-1);
const SLAB = 0.3; // épaisseur des planchers
export const CEILING = FLOORS[1] - SLAB; // plafond du rez-de-chaussée

export const GRID = [
  '########################################################',
  '#......................................................#',
  '#.#...#..####..##.##..#####..c......###...#...#....#...#',
  '#........#.....#...#...........##.....#...#.c.#....#...#',
  '#...#....#..c..........c.......##.....#c..#...#..#####.#',
  '#........#.....#...#.............c....###.#...#....#...#',
  '#.#...#........##.##..#####........................#...#',
  '#......................................................#',
  '#......................................................#',
  '#.#...#..####..c..#####.KKKKKK..######...c.###...c.....#',
  '#.#.c.#..#........#...#.KKKKKK........#......#.....##..#',
  '#.#...#..#..##..c.......KKKKKK.....c..#..##..#.....##..#',
  '#.#...#.................KKKKKK.......................c.#',
  '#.......................KKKKKK.........................#',
  '#........##...................................c........#',
  '#.#####..#.....####.......c......####.......##...##.##.#',
  '#........#.c...#......##......##....#..#....##...#...#.#',
  '#..c...........#..c...#........#....#..#...............#',
  '#.........##...#......#..c.....#.......#....c.#..#...#.#',
  '#.#####....#...##.##..#........#..###..#.....##..##.##.#',
  '#........c.#..........................c................#',
  '#...............c...........................#..........#',
  '#...#....##.................................###..#...#.#',
  '#...#....##....###..#..............#..###..............#',
  '#.#####........#....#..BBBBiiBBBB..#....#.....c....#...#',
  '#...#......c...#....#..BissiiiiiB..#..c.#...##.........#',
  '#...#....###...#..c.#..BiiBBiiBiB..#....#....#...#...#.#',
  '#........#.............iiiBiiiiii......................#',
  '#......................iiiiiiBiii.............#........#',
  '#.c.......#....#....#..BiBiiBBiiB..#....#...###..####..#',
  '#...##....##...#.c..#..BiiiiiiiiB..#....#...c....#.....#',
  '#...##...c.....#....#..BBBBiiBBBB..#..c.#........#..c..#',
  '#.....c........###..#..............#..###....##..#.....#',
  '#........###.................................##........#',
  '#..........#.....c....................c................#',
  '#..................##..........####....#....#.c........#',
  '#.##.##..##.....#..#...c...#......#....#....#......#...#',
  '#.#...#..#.c....#..#.......#......#....#....##.....#...#',
  '#...............#......###.#...c.......##........#####.#',
  '#.#...#...##....####...#........#..#........c.#....#...#',
  '#.##.##...##...........#........#..###........#....#...#',
  '#........c...................................##........#',
  '#.###............................................#...#.#',
  '#...#............................................#.c.#.#',
  '#...#c...##..####...c...#..#...##..c..####...#...#...#.#',
  '#...###..#......#..##...#..#....#.........#..#...#...#.#',
  '#........#..c...#..##...####..c.#..###..c....#.........#',
  '#......................................................#',
  '#......................................................#',
  '#...#....c.....###....#...#..#...#..#####.####...##.##.#',
  '#...#......##....#....#.c.#...............#......#...#.#',
  '#.#####....##....#c...#...#....#.....c....#..c.........#',
  '#...#........c...###..#...#...............#......#...#.#',
  '#...#........................#...#..#####........##.##.#',
  '#......................................................#',
  '########################################################',
];

export const ROWS = GRID.length;
export const COLS = GRID[0].length;
export const SIZE_X = COLS * CELL;
export const SIZE_Z = ROWS * CELL;

export const toCell = (v) => Math.floor(v / CELL);
export const center = (c) => (c + 0.5) * CELL;
// Murs (et caisses) détruits, en attendant leur reconstruction : numéros de case (ligne × COLS + colonne).
export const broken = new Set();
// Vrai après une nuke : l'immeuble et le kebab ne sont plus que des gravats ('d' = tas de débris).
export let razed = false;
export const setRazed = (on) => { razed = on; };
const heap = (c, cx, cz) => 'Bs'.includes(c) && (cx * 7 + cz * 3) % 5 < 3;
export const cellAt = (cx, cz) => {
  const c = GRID[cz]?.[cx] ?? '#';
  if ((c === '#' || c === 'c') && broken.has(cz * COLS + cx)) return '.';
  if (razed && 'BisK'.includes(c)) return heap(c, cx, cz) ? 'd' : '.';
  return c;
};
// Vrai sur le contour de la map (et au-delà), qui est indestructible et infranchissable.
export const outside = (x, z) => x < CELL || z < CELL || x >= SIZE_X - CELL || z >= SIZE_Z - CELL;
// Murs destructibles encore debout à moins de r mètres d'un point.
export function wallsNear(x, z, r) {
  const list = [];
  for (let cz = Math.max(1, toCell(z - r)); cz <= Math.min(ROWS - 2, toCell(z + r)); cz++)
    for (let cx = Math.max(1, toCell(x - r)); cx <= Math.min(COLS - 2, toCell(x + r)); cx++)
      if (cellAt(cx, cz) === '#' && cellDistance(cz * COLS + cx, x, z) <= r) list.push(cz * COLS + cx);
  return list;
}
// Distance entre un point et une case.
export function cellDistance(cell, x, z) {
  const x0 = (cell % COLS) * CELL, z0 = Math.floor(cell / COLS) * CELL;
  return Math.hypot(Math.max(x0 - x, 0, x - x0 - CELL), Math.max(z0 - z, 0, z - z0 - CELL));
}
export const isWall = (cx, cz) => '#B'.includes(cellAt(cx, cz));

const HEIGHTS = { '#': WALL_H, c: CRATE_H, d: HEAP_H };
export const heightAt = (cx, cz) => HEIGHTS[cellAt(cx, cz)] ?? 0; // hauteur du sol hors immeuble

// ---------- Immeuble ----------
// Emprise, en unités du monde.
const built = GRID.flatMap((row, z) => [...row].flatMap((c, x) => ('Bis'.includes(c) ? [[x, z]] : [])));
const xs = built.map((b) => b[0]), zs = built.map((b) => b[1]);
export const BUILDING = {
  x0: Math.min(...xs) * CELL, x1: (Math.max(...xs) + 1) * CELL,
  z0: Math.min(...zs) * CELL, z1: (Math.max(...zs) + 1) * CELL,
};

// Tout l'immeuble est fait de boîtes et de rampes, utilisées pour l'affichage ET les collisions.
export const BOXES = []; // { kind, x0, x1, y0, y1, z0, z1, gone } (gone : morceau détruit)
const PIECE = 2; // taille maximale d'un morceau de l'immeuble, en mètres
export const RAMPS = []; // escaliers : { x0, x1, z0, z1, y0, y1, dir } (dir = 1 : monte vers +x)
export const HELIPAD = { x: BUILDING.x0 + 26, z: BUILDING.z0 + 18, size: 16, y: BUILDING_H + 0.3 };
{
  const { x0, x1, z0, z1 } = BUILDING;
  // Chaque boîte est découpée en morceaux, pour pouvoir y faire des trous.
  const cut = (a, b) => {
    const marks = [a];
    for (let m = (Math.floor(a / PIECE) + 1) * PIECE; m < b; m += PIECE) marks.push(m);
    return marks.map((m, i) => [m, marks[i + 1] ?? b]);
  };
  const box = (kind, ax, bx, ay, by, az, bz) => {
    for (const [px0, px1] of cut(ax, bx)) for (const [pz0, pz1] of cut(az, bz))
      BOXES.push({ kind, x0: px0, x1: px1, y0: ay, y1: by, z0: pz0, z1: pz1, gone: false });
  };
  const roof = FLOORS.length - 1;
  const c0 = x0 / CELL, r0 = z0 / CELL; // première colonne et première ligne de l'immeuble

  // Rez-de-chaussée : murs de la grille
  for (const [cx, cz] of built)
    if (cellAt(cx, cz) === 'B') box('plaster', cx * CELL, (cx + 1) * CELL, 0, CEILING, cz * CELL, (cz + 1) * CELL);

  // Escaliers en zigzag : volées côté nord vers l'est, volées côté sud vers l'ouest
  const sx0 = (c0 + 2) * CELL, sx1 = (c0 + 4) * CELL;
  const lane = (k) => (r0 + 1 + (k % 2)) * CELL; // z de la volée qui part de l'étage k
  for (let k = 0; k < roof; k++)
    RAMPS.push({ x0: sx0, x1: sx1, z0: lane(k), z1: lane(k) + CELL, y0: FLOORS[k], y1: FLOORS[k + 1], dir: k % 2 ? -1 : 1 });

  for (let k = 1; k <= roof; k++) {
    const y = FLOORS[k], h0 = lane(k - 1), h1 = h0 + CELL, up = k % 2 === 1; // up : la volée arrive côté est
    // Plancher, percé là où arrive l'escalier
    box('slab', x0, x1, y - SLAB, y, z0, h0);
    box('slab', x0, x1, y - SLAB, y, h1, z1);
    box('slab', x0, sx0, y - SLAB, y, h0, h1);
    box('slab', sx1, x1, y - SLAB, y, h0, h1);
    // Garde-corps autour du trou (sur le toit : abri d'escalier avec une porte)
    const [kind, e, h] = k === roof ? ['shed', 0.2, 4.2] : ['rail', 0.12, 1];
    box(kind, sx0 - e, sx1 + e, y, y + h, h0 - e, h0);
    box(kind, sx0 - e, sx1 + e, y, y + h, h1, h1 + e);
    if (up) box(kind, sx0 - e, sx0, y, y + h, h0, h1);
    else box(kind, sx1, sx1 + e, y, y + h, h0, h1);
    if (k === roof) { box('shed', sx0 - 0.5, sx1 + 0.8, y + h, y + h + 0.25, h0 - 0.5, h1 + 0.5); continue; }

    // Façades : une fenêtre ouverte par case
    const T = 0.5, top = FLOORS[k + 1] - SLAB;
    const wall = (from, to, put) => {
      for (let a = from; a < to; a += CELL) {
        put(a, a + 1, y, top); put(a + 3, a + 4, y, top);
        put(a + 1, a + 3, y, y + 1.1); put(a + 1, a + 3, y + 3.3, top);
      }
    };
    for (const z of [z0, z1 - T]) wall(x0, x1, (a, b, ay, by) => box('brick', a, b, ay, by, z, z + T));
    for (const x of [x0, x1 - T])
      wall(z0, z1, (a, b, ay, by) => box('brick', x, x + T, ay, by, Math.max(a, z0 + T), Math.min(b, z1 - T)));

    // Cloisons, avec des passages d'une case qui changent à chaque étage
    const doorsA = (up ? [1, 5] : [3, 6]).map((n) => r0 + n), doorB = c0 + (up ? 4 : 1);
    const wx = (c0 + 6) * CELL, wz = (r0 + 4) * CELL;
    for (let cz = z0 / CELL; cz < z1 / CELL; cz++)
      if (!doorsA.includes(cz)) box('plaster', wx - 0.1, wx + 0.1, y, top, Math.max(cz * CELL, z0 + T), Math.min((cz + 1) * CELL, z1 - T));
    for (let cx = x0 / CELL; cx < c0 + 6; cx++)
      if (cx !== doorB) box('plaster', Math.max(cx * CELL, x0 + T), Math.min((cx + 1) * CELL, wx - 0.1), y, top, wz - 0.1, wz + 0.1);
  }

  // Toit : rebord, climatiseurs (trop hauts pour grimper dessus) et héliport
  const y = BUILDING_H, P = 0.5;
  box('edge', x0, x1, y, y + 1, z0, z0 + P);
  box('edge', x0, x1, y, y + 1, z1 - P, z1);
  box('edge', x0, x0 + P, y, y + 1, z0 + P, z1 - P);
  box('edge', x1 - P, x1, y, y + 1, z0 + P, z1 - P);
  for (const z of [z0 + 16, z0 + 23]) box('vent', x0 + 5, x0 + 8, y, y + 2.8, z, z + 2.4);
  const { x: px, z: pz, size } = HELIPAD;
  box('pad', px - size / 2, px + size / 2, y, HELIPAD.y, pz - size / 2, pz + size / 2);
}

// Morceaux destructibles de l'immeuble (tout sauf les escaliers), désignés par leur numéro.
export const PIECES = [...BOXES];
const gap = (v, a, b) => Math.max(a - v, 0, v - b);
// Numéros des morceaux encore en place à moins de r mètres d'un point.
export const piecesNear = ({ x, y, z }, r) => PIECES.flatMap((b, i) =>
  (!b.gone && Math.hypot(gap(x, b.x0, b.x1), gap(y, b.y0, b.y1), gap(z, b.z0, b.z1)) <= r ? [i] : []));

// Morceaux qui se touchent par une face : ils se tiennent entre eux.
let holds = null;
function neighbours() {
  const touch = (a, b) => {
    const z = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
    if (z < -0.01) return false;
    const y = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    if (y < -0.01) return false;
    const x = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    return x > -0.01 && (x > 0.01) + (y > 0.01) + (z > 0.01) >= 2;
  };
  const list = PIECES.map(() => []), order = PIECES.map((_, i) => i).sort((a, b) => PIECES[a].x0 - PIECES[b].x0);
  order.forEach((i, n) => {
    for (let m = n + 1; m < order.length && PIECES[order[m]].x0 <= PIECES[i].x1 + 0.01; m++)
      if (touch(PIECES[i], PIECES[order[m]])) { list[i].push(order[m]); list[order[m]].push(i); }
  });
  return list;
}
// Numéros des morceaux encore en place mais qui ne sont plus reliés au sol.
export function floating() {
  holds ??= neighbours();
  const held = new Set(PIECES.flatMap((b, i) => (!b.gone && b.y0 === 0 ? [i] : [])));
  for (const i of held) for (const o of holds[i]) if (!PIECES[o].gone) held.add(o);
  return PIECES.flatMap((b, i) => (b.gone || held.has(i) ? [] : [i]));
}

// ---------- Kebab ----------
const shop = GRID.flatMap((row, z) => [...row].flatMap((c, x) => (c === 'K' ? [[x, z]] : [])));
export const KEBAB = { x: shop[0][0] * CELL, z: shop[0][1] * CELL }; // coin nord-ouest
BOXES.push(...kebabBoxes(KEBAB.x, KEBAB.z));

// Tout ce qu'une nuke détruit case par case : les murs, sauf le contour de la map, et les caisses.
export const BREAKABLE = GRID.flatMap((row, z) => [...row].flatMap((c, x) =>
  ('#c'.includes(c) && x > 0 && z > 0 && x < COLS - 1 && z < ROWS - 1 ? [z * COLS + x] : [])));

// Fait sortir ce qui se trouve là où l'immeuble ou le kebab va se relever.
const PLOTS = [{ ...BUILDING, top: BUILDING_H + 4.5 }, { x0: KEBAB.x, x1: KEBAB.x + 24, z0: KEBAB.z, z1: KEBAB.z + 20, top: 7 }];
export function evict(o) {
  for (const { x0, x1, z0, z1, top } of PLOTS) {
    if (o.x < x0 - 3 || o.x > x1 + 3 || o.z < z0 - 3 || o.z > z1 + 3 || o.y > top) continue;
    const sides = [[o.x - x0, 'x', x0 - 3.2], [x1 - o.x, 'x', x1 + 3.2], [o.z - z0, 'z', z0 - 3.2], [z1 - o.z, 'z', z1 + 3.2]];
    const [, axis, to] = sides.sort((a, b) => a[0] - b[0])[0];
    o[axis] = to;
    o.y = 0;
    return true;
  }
  return false;
}

// Boîtes et rampes rangées par quart de case, pour ne pas toutes les tester à chaque fois.
const HALF = CELL / 2, quarter = (x, z) => Math.floor(z / HALF) * COLS * 2 + Math.floor(x / HALF);
const byPlace = new Map([...built, ...shop].flatMap(([cx, cz]) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => {
  const x = cx * CELL + i * HALF, z = cz * CELL + j * HALF;
  const over = (b) => b.x0 < x + HALF && b.x1 > x && b.z0 < z + HALF && b.z1 > z;
  return [quarter(x, z), { boxes: BOXES.filter(over), ramps: RAMPS.filter(over) }];
})));

const NONE = [], WALL = [[0, WALL_H]], CRATE = [[0, CRATE_H]], HEAP = [[0, HEAP_H]];
const inside = (b, x, z) => x >= b.x0 && x < b.x1 && z >= b.z0 && z < b.z1;

// Tranches pleines [bas, haut] à la verticale d'un point.
export function spans(x, z) {
  const cx = toCell(x), cz = toCell(z), c = cellAt(cx, cz);
  if (c === '.') return NONE;
  if (c === '#') return WALL;
  if (c === 'c') return CRATE;
  if (c === 'd') return HEAP;
  const list = [], { boxes, ramps } = byPlace.get(quarter(x, z));
  for (const b of boxes) if (!b.gone && inside(b, x, z)) list.push([b.y0, b.y1, b.glass]);
  for (const r of ramps) {
    if (!inside(r, x, z)) continue;
    const t = (x - r.x0) / (r.x1 - r.x0);
    list.push([r.y0, r.y0 + (r.y1 - r.y0) * (r.dir > 0 ? t : 1 - t)]);
  }
  return list;
}

// Vrai si une balle s'arrête en ce point : mur, caisse, plancher, escalier… mais pas une vitre.
export const solid = (x, y, z) => spans(x, z).some(([lo, hi, glass]) => !glass && y >= lo && y < hi);

// Vrai si quelque chose de plein se trouve entre les hauteurs from et to.
export const obstructed = (x, z, from, to) => spans(x, z).some(([lo, hi]) => hi > from && lo < to);

// Vrai au-dessus d'un endroit où les bots ne peuvent pas aller (murs, abri et climatiseurs du toit, toit du kebab) :
// les voitures n'y passent pas et on n'y descend pas d'un véhicule. Un joueur peut y sauter et y rester.
export function perch(x, y, z) {
  const cx = toCell(x), cz = toCell(z);
  if (cellAt(cx, cz) === '#') return true;
  if (razed) return false;
  const over = (b) => !b.gone && ['shed', 'vent', 'k-roof', 'k-fascia'].includes(b.kind) && y >= b.y1 - 0.1 && inside(b, x, z);
  return !!byPlace.get(quarter(x, z))?.boxes.some(over);
}

// Sol le plus haut sous le point, sans dépasser max.
export function floorAt(x, z, max) {
  let y = 0;
  for (const [, hi] of spans(x, z)) if (hi <= max && hi > y) y = hi;
  return y;
}
