// Déplacement des nextbots : recherche de chemin (étages compris) + ligne de vue.
import { BREAKABLE, CELL, COLS, GRID, PIECES, ROWS, broken, setRazed, SIZE_X, SIZE_Z, cellAt, center, floorAt, isWall, obstructed, spans } from './public/map.js';

const RADIUS = 1;
const HEAD = 3; // hauteur libre nécessaire
const LOOK_AHEAD = 10; // cases du chemin examinées pour couper au plus court
const THINK = 0.25; // secondes entre deux recherches de chemin (c'est le calcul le plus lourd)

// Un bot franchit une caisse posée au sol, mais pas un garde-corps dans les étages.
const stepFrom = (y) => (y < 0.2 ? 1.5 : 0.6);

const openCells = [];
for (let z = 0; z < ROWS; z++) for (let x = 0; x < COLS; x++) if (!isWall(x, z) && !'sK'.includes(cellAt(x, z))) openCells.push([x, z]);

// Vrai si un bot peut aller tout droit de a vers b : ni mur, ni vide, et b au même niveau à l'arrivée.
export function clearLine(a, b, r = RADIUS) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  let y = a.y;
  if (len > 0.01) {
    const ox = (-dz / len) * r, oz = (dx / len) * r;
    const n = Math.ceil(len / 0.4);
    for (let i = 0; i <= n; i++) {
      const x = a.x + (dx * i) / n, z = a.z + (dz * i) / n;
      const next = floorAt(x, z, y + stepFrom(y));
      if (y - next > stepFrom(next)) return false;
      const low = y + stepFrom(y), high = next + HEAD;
      if (obstructed(x, z, low, high) || obstructed(x + ox, z + oz, low, high) || obstructed(x - ox, z - oz, low, high)) return false;
      y = next;
    }
  }
  return Math.abs(y - b.y) < 1;
}

// ---------- Graphe : une case par étage, reliée à ses voisines ----------
export const nodes = []; // { x, y, z, links, i }
const at = new Map(); // numéro de case -> nœuds de la case
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const around = (cell) => SIDES.flatMap(([dx, dz]) => at.get(cell + dz * COLS + dx) ?? []);

// Ces calculs sont lourds : on les garde, car seul le contenu des cases concernées compte.
// On ne garde pas ceux des cases de l'immeuble où il manque des morceaux (holed).
const known = new Map();
function remember(key, compute) {
  if (!known.has(key)) known.set(key, compute());
  return known.get(key);
}
const holed = new Set();
const kind = (cell) => cellAt(cell % COLS, Math.floor(cell / COLS));
const cellOf = (n) => Math.floor(n.z / CELL) * COLS + Math.floor(n.x / CELL);
function linked(a, b) {
  if (Math.abs(a.y - b.y) > 3.5) return false; // pas au même étage, même par l'escalier
  const ca = cellOf(a), cb = cellOf(b);
  if (holed.has(ca) || holed.has(cb)) return clearLine(a, b);
  return remember(`${ca}${kind(ca)}${a.y},${cb}${kind(cb)}${b.y}`, () => clearLine(a, b));
}

// Endroits où un bot tient debout dans une case.
function standing(cell) {
  const cx = cell % COLS, cz = Math.floor(cell / COLS), x = center(cx), z = center(cz);
  if (cellAt(cx, cz) === '#') return [];
  const levels = () => [...new Set([0, ...spans(x, z).map(([, hi]) => hi)])].filter((y) => !obstructed(x, z, y + 0.01, y + HEAD));
  return (holed.has(cell) ? levels() : remember(`${cell}${kind(cell)}`, levels))
    .map((y) => ({ x, y, z, links: [] }));
}

const stale = new Set(); // cases de l'immeuble qui ont changé depuis le dernier calcul
function buildGraph() {
  at.clear();
  stale.clear();
  for (let cell = 0; cell < ROWS * COLS; cell++) {
    const list = standing(cell);
    if (list.length) at.set(cell, list);
  }
  for (const [cell, list] of at) for (const n of list) for (const o of around(cell)) if (linked(n, o)) n.links.push(o);
  keepReachable();
}
// On ne garde que ce qui est accessible depuis le coin de la map.
function keepReachable() {
  for (const n of nodes) n.i = undefined;
  nodes.length = 0;
  const seen = new Set([at.get(COLS + 1)[0]]);
  for (const n of seen) for (const o of n.links) seen.add(o);
  for (const n of seen) { n.i = nodes.length; nodes.push(n); }
}
buildGraph();

// Recalcule une case qui vient de changer, et ses liens avec ses voisines.
function refresh(cell) {
  for (const n of at.get(cell) ?? []) {
    if (n.i === undefined) continue; // case inaccessible
    for (const o of around(cell)) o.links = o.links.filter((l) => l !== n);
    const end = nodes.pop();
    if (end !== n) { nodes[n.i] = end; end.i = n.i; }
  }
  at.delete(cell);
  const list = standing(cell);
  if (!list.length) return;
  at.set(cell, list);
  for (const n of list) {
    n.i = nodes.length;
    nodes.push(n);
    for (const o of around(cell)) {
      if (o.i === undefined) continue;
      if (linked(n, o)) n.links.push(o);
      if (linked(o, n)) o.links.push(n);
    }
  }
}

// Un mur détruit devient un passage, puis se referme quand il est reconstruit.
export function openWall(cell) {
  if (broken.has(cell)) return;
  broken.add(cell);
  refresh(cell);
}
export function closeWall(cell) {
  if (broken.delete(cell)) refresh(cell);
}

// Morceaux d'immeuble détruits ou remis en place. Le graphe se recalcule à part, avec replan().
export function setPieces(ids, gone) {
  ids = [...ids];
  for (const i of ids) PIECES[i].gone = gone;
  const mark = (b, set) => {
    for (let cz = Math.floor(b.z0 / CELL); cz * CELL < b.z1; cz++) for (let cx = Math.floor(b.x0 / CELL); cx * CELL < b.x1; cx++) set.add(cz * COLS + cx);
  };
  for (const i of ids) mark(PIECES[i], stale);
  holed.clear();
  for (const b of PIECES) if (b.gone) mark(b, holed);
}
// Met le graphe à jour autour de ces morceaux seulement : tout recalculer ferait saccader la partie.
export function replan() {
  for (const cell of stale) {
    const list = standing(cell);
    if (list.length) at.set(cell, list); else at.delete(cell);
  }
  const touched = new Set([...stale].flatMap((cell) => [cell, ...SIDES.map(([dx, dz]) => cell + dz * COLS + dx)]));
  for (const cell of touched) for (const n of at.get(cell) ?? []) n.links = around(cell).filter((o) => linked(n, o));
  stale.clear();
  keepReachable();
}

// Nuke : tout tombe d'un coup. L'immeuble et le kebab se relèvent ensemble, les murs un par un avec closeWall.
export function razeMap() {
  for (const cell of BREAKABLE) broken.add(cell);
  setRazed(true);
  buildGraph();
}
export function raiseBuildings() {
  setRazed(false);
  buildGraph();
}

function nearestNode(p) {
  let best = null, bestD = Infinity;
  for (const n of nodes) {
    const d = Math.hypot(n.x - p.x, n.z - p.z) + 3 * Math.abs(n.y - p.y);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

// Plus court chemin, départ et arrivée compris, ou null.
function findPath(from, to) {
  const prev = new Array(nodes.length);
  prev[from.i] = from;
  const queue = [from];
  for (const cur of queue) {
    if (cur === to) {
      const path = [cur];
      for (let n = cur; n !== from;) path.push(n = prev[n.i]);
      return path.reverse();
    }
    for (const o of cur.links) if (!prev[o.i]) { prev[o.i] = cur; queue.push(o); }
  }
  return null;
}

// Une case libre au rez-de-chaussée, tirée au hasard, la plus éloignée possible des points donnés.
export function farSpawn(avoid) {
  let best = null, bestD = -1;
  for (let i = 0; i < 25; i++) {
    const [cx, cz] = openCells[Math.floor(Math.random() * openCells.length)];
    const x = center(cx), z = center(cz);
    const d = Math.min(1e6, ...avoid.map((p) => Math.hypot(p.x - x, p.z - z)));
    if (d > bestD) { bestD = d; best = { x, y: floorAt(x, z, 2), z }; }
  }
  return best;
}

// Un endroit accessible à quelques mètres d'un joueur, si possible au même étage.
export function nearSpawn(p, min = 12, max = 20) {
  const ring = nodes.filter((n) => { const d = Math.hypot(n.x - p.x, n.z - p.z); return d >= min && d <= max; });
  if (!ring.length) return farSpawn([p]);
  const level = Math.min(...ring.map((n) => Math.abs(n.y - p.y)));
  const list = ring.filter((n) => Math.abs(n.y - p.y) < level + 1), { x, y, z } = list[Math.floor(Math.random() * list.length)];
  return { x, y, z };
}

// Une case à ciel ouvert, au hasard, pour un largage (jamais à la place d'un mur détruit).
const sky = GRID.flatMap((row, z) => [...row].flatMap((c, x) => (c === '.' ? [[x, z]] : [])));
export function dropSpot() {
  const [cx, cz] = sky[Math.floor(Math.random() * sky.length)];
  return { x: center(cx), z: center(cz) };
}

// ---------- Courte échelle : un bot grimpe sur celui qu'il chevauche, puis bondit vers sa cible ----------
// near : écart qui déclenche ; climb, stand : secondes pour grimper puis prendre appui ; rest : secondes avant de recommencer.
const HOP = { near: 2.2, climb: 0.3, stand: 0.4, rest: 5, reach: 14, gravity: 22, speed: 18,
  air: 16, chase: 26 }; // hélico : distance au sol qui déclenche le bond, vitesse pour le suivre en l'air
const tall = (b) => (b.target ? 3 : 4); // l'amongus est un peu plus petit

function tryClimb(bot, others) {
  if (bot.rest > 0 || others.some((o) => o.hop?.base === bot)) return;
  const base = others.find((o) => o !== bot && !o.hop && Math.abs(o.y - bot.y) < 1 && Math.hypot(o.x - bot.x, o.z - bot.z) < HOP.near
    && !others.some((r) => r.hop?.base === o) && !obstructed(o.x, o.z, o.y + 1.5, o.y + tall(o) + HEAD));
  if (base) bot.hop = { base, t: 0, from: { x: bot.x, y: bot.y, z: bot.z } };
}

function leap(bot, target) {
  const { pilot } = target;
  if (pilot && Math.hypot(pilot.x - bot.x, pilot.z - bot.z) < HOP.air) {
    bot.hop = { pilot, to: pilot, vy: 1, left: 1 }; // l'élan est calculé à chaque pas, voir stepHop
    return;
  }
  const dx = target.x - bot.x, dz = target.z - bot.z, k = Math.min(1, HOP.reach / (Math.hypot(dx, dz) || 1));
  const to = { x: bot.x + dx * k, z: bot.z + dz * k };
  to.y = k === 1 ? target.y : floorAt(to.x, to.z, bot.y);
  const top = Math.max(bot.y, to.y) + 2; // sommet du saut
  const vy = Math.sqrt(2 * HOP.gravity * (top - bot.y));
  bot.hop = { to, vy, left: vy / HOP.gravity + Math.sqrt((2 * (top - to.y)) / HOP.gravity) };
}

function stepHop(bot, target, others, dt) {
  const h = bot.hop;
  if (h.base) {
    h.t += dt;
    if (h.t > HOP.climb + HOP.stand || !others.includes(h.base)) {
      leap(bot, target);
      if (bot.hop.pilot && others.includes(h.base) && !h.base.hop) leap(h.base, target); // l'autre le suit vers l'hélico
      return;
    }
    const k = Math.min(1, h.t / HOP.climb);
    bot.x = h.from.x + (h.base.x - h.from.x) * k;
    bot.z = h.from.z + (h.base.z - h.from.z) * k;
    bot.y = h.from.y + (h.base.y + tall(h.base) - h.from.y) * Math.sqrt(k);
    return;
  }
  // En l'air : il longe un mur tant qu'il n'est pas assez haut pour passer au-dessus.
  h.left = Math.max(0.05, h.left - dt);
  if (h.pilot) {
    const p = h.pilot;
    if (!p.alive || !p.flying || (h.vy < 0 && bot.y < p.y - 3)) { h.pilot = null; h.to = { x: bot.x, z: bot.z }; } // raté : il retombe
    else {
      h.to = p;
      // Toujours assez d'élan pour dépasser l'hélico, quelle que soit sa hauteur.
      if (h.vy > 0) h.vy = Math.max(h.vy, Math.sqrt(2 * HOP.gravity * Math.max(0, p.y + 1.5 - bot.y)));
      h.left = Math.max(0.05, h.vy / HOP.gravity);
    }
  }
  const dx = h.to.x - bot.x, dz = h.to.z - bot.z, len = Math.hypot(dx, dz), step = Math.min(len, (h.pilot ? HOP.chase : HOP.speed) * dt, (len / h.left) * dt);
  if (len > 0.01) {
    const x = Math.max(CELL, Math.min(SIZE_X - CELL, bot.x + (dx / len) * step)), z = Math.max(CELL, Math.min(SIZE_Z - CELL, bot.z + (dz / len) * step));
    if (!obstructed(x, bot.z, bot.y + 0.3, bot.y + HEAD)) bot.x = x;
    if (!obstructed(bot.x, z, bot.y + 0.3, bot.y + HEAD)) bot.z = z;
  }
  const floor = floorAt(bot.x, bot.z, bot.y + 0.3);
  h.vy -= HOP.gravity * dt;
  if (h.vy > 0 && obstructed(bot.x, bot.z, bot.y + 0.3, bot.y + HEAD + h.vy * dt)) h.vy = 0; // plafond
  bot.y += h.vy * dt;
  if (h.vy > 0 || bot.y > floor) return;
  bot.y = floor;
  bot.hop = null;
  bot.rest = HOP.rest;
  bot.wait = 0;
}

export function moveBot(bot, players, others, dt) {
  let target = null, bestD = Infinity;
  for (const p of players) {
    const d = Math.hypot(p.x - bot.x, p.z - bot.z) + 4 * Math.abs(p.y - bot.y);
    if (d < bestD) { bestD = d; target = p; }
  }
  if (target) {
    bot.goal = null;
    // Un joueur en l'air est attendu là où il va retomber.
    target = { x: target.x, y: floorAt(target.x, target.z, target.y + 0.1), z: target.z, pilot: target.flying ? target : null };
  } else {
    if (!bot.goal || Math.hypot(bot.goal.x - bot.x, bot.goal.z - bot.z) < 1) bot.goal = farSpawn([]);
    target = bot.goal;
  }

  bot.rest = Math.max(0, (bot.rest ?? 0) - dt);
  if (!bot.hop) tryClimb(bot, others);
  if (bot.hop) return stepHop(bot, target, others, dt);

  let aim = target;
  bot.wait = (bot.wait ?? 0) - dt;
  if (clearLine(bot, target)) {
    bot.wait = 0;
  } else if (bot.wait > 0 && Math.hypot(bot.aim.x - bot.x, bot.aim.z - bot.z) > 0.3) {
    aim = bot.aim;
  } else {
    const start = nearestNode(bot);
    const path = findPath(start, nearestNode(target));
    aim = start;
    // On vise le point le plus avancé du chemin atteignable en ligne droite.
    for (let i = path ? Math.min(path.length - 1, LOOK_AHEAD) : 0; i > 0; i--) {
      if (clearLine(bot, path[i])) { aim = path[i]; break; }
    }
    // Cible collée à un mur dans la même case : on fonce dessus.
    // Mais s'il est perché (sur un mur, un toit), on l'attend en bas sans entrer dans le mur.
    if (path?.length === 1 && Math.abs(target.y - bot.y) < 2) aim = target;
    bot.aim = aim;
    bot.wait = THINK;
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
    if (o === bot || o.hop || Math.abs(o.y - bot.y) > 3) continue;
    const ex = bot.x - o.x, ez = bot.z - o.z;
    const d = Math.hypot(ex, ez);
    if (d >= 2.5) continue;
    const a = d > 0.01 ? Math.atan2(ez, ex) : Math.random() * Math.PI * 2;
    const push = (2.5 - d) * dt * 2;
    const to = { x: bot.x + Math.cos(a) * push, y: bot.y, z: bot.z + Math.sin(a) * push };
    if (clearLine(bot, to)) { bot.x = to.x; bot.z = to.z; }
  }
  bot.x = Math.max(CELL, Math.min(SIZE_X - CELL, bot.x));
  bot.z = Math.max(CELL, Math.min(SIZE_Z - CELL, bot.z));
  const floor = floorAt(bot.x, bot.z, bot.y + 1.5);
  bot.y = bot.y - floor > 1.6 ? Math.max(floor, bot.y - 20 * dt) : floor; // il tombe s'il quitte le haut d'un mur
}
