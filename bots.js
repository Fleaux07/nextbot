// Déplacement des nextbots : recherche de chemin sur la grille + ligne de vue.
import { CELL, COLS, ROWS, SIZE_X, SIZE_Z, center, isWall, toCell } from './public/map.js';

const RADIUS = 1;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const openCells = [];
for (let z = 0; z < ROWS; z++) for (let x = 0; x < COLS; x++) if (!isWall(x, z)) openCells.push([x, z]);

const free = (x, z) => !isWall(toCell(x), toCell(z));

// Vrai si un bot peut aller tout droit de a vers b sans toucher un mur.
export function clearLine(ax, az, bx, bz, r = RADIUS) {
  const dx = bx - ax, dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.01) return true;
  const ox = (-dz / len) * r, oz = (dx / len) * r;
  const n = Math.ceil(len / 0.4);
  for (let i = 0; i <= n; i++) {
    const x = ax + (dx * i) / n, z = az + (dz * i) / n;
    if (!free(x, z) || !free(x + ox, z + oz) || !free(x - ox, z - oz)) return false;
  }
  return true;
}

// Plus court chemin (liste de cellules), ou null.
function findPath(sx, sz, tx, tz) {
  const key = (x, z) => z * COLS + x;
  const prev = new Map([[key(sx, sz), null]]);
  const queue = [[sx, sz]];
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    if (cur[0] === tx && cur[1] === tz) {
      const path = [];
      for (let c = cur; c; c = prev.get(key(c[0], c[1]))) path.push(c);
      return path.reverse();
    }
    for (const [dx, dz] of DIRS) {
      const x = cur[0] + dx, z = cur[1] + dz;
      if (isWall(x, z) || prev.has(key(x, z))) continue;
      prev.set(key(x, z), cur);
      queue.push([x, z]);
    }
  }
  return null;
}

// Une case libre tirée au hasard, la plus éloignée possible des points donnés.
export function farSpawn(avoid) {
  let best = null, bestD = -1;
  for (let i = 0; i < 25; i++) {
    const [cx, cz] = openCells[Math.floor(Math.random() * openCells.length)];
    const x = center(cx), z = center(cz);
    const d = Math.min(1e6, ...avoid.map((p) => Math.hypot(p.x - x, p.z - z)));
    if (d > bestD) { bestD = d; best = { x, z }; }
  }
  return best;
}

export function moveBot(bot, players, others, dt) {
  let target = null, bestD = Infinity;
  for (const p of players) {
    const d = Math.hypot(p.x - bot.x, p.z - bot.z);
    if (d < bestD) { bestD = d; target = p; }
  }
  if (target) {
    bot.goal = null;
  } else {
    if (!bot.goal || Math.hypot(bot.goal.x - bot.x, bot.goal.z - bot.z) < 1) bot.goal = farSpawn([]);
    target = bot.goal;
  }

  let aim = target;
  if (!clearLine(bot.x, bot.z, target.x, target.z)) {
    const cx = toCell(bot.x), cz = toCell(bot.z);
    const path = findPath(cx, cz, toCell(target.x), toCell(target.z));
    aim = { x: center(cx), z: center(cz) };
    // On vise la case la plus avancée du chemin atteignable en ligne droite.
    for (let i = path ? path.length - 1 : 0; i > 0; i--) {
      const x = center(path[i][0]), z = center(path[i][1]);
      if (clearLine(bot.x, bot.z, x, z)) { aim = { x, z }; break; }
    }
    // Cible collée à un mur dans la même case : on fonce dessus.
    if (path?.length === 1) aim = target;
  }

  const dx = aim.x - bot.x, dz = aim.z - bot.z;
  const len = Math.hypot(dx, dz);
  if (len > 0.01) {
    const step = Math.min(len, bot.speed * dt);
    bot.x += (dx / len) * step;
    bot.z += (dz / len) * step;
  }

  // Évite que les bots se superposent.
  for (const o of others) {
    if (o === bot) continue;
    const ex = bot.x - o.x, ez = bot.z - o.z;
    const d = Math.hypot(ex, ez);
    if (d >= 2.5) continue;
    const a = d > 0.01 ? Math.atan2(ez, ex) : Math.random() * Math.PI * 2;
    const push = (2.5 - d) * dt * 2;
    const nx = bot.x + Math.cos(a) * push, nz = bot.z + Math.sin(a) * push;
    if (clearLine(bot.x, bot.z, nx, nz)) { bot.x = nx; bot.z = nz; }
  }
  bot.x = Math.max(CELL, Math.min(SIZE_X - CELL, bot.x));
  bot.z = Math.max(CELL, Math.min(SIZE_Z - CELL, bot.z));
}
