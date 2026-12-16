// Banana car : réglages, conduite et collisions (partagé entre le serveur et le client).
import { CELL, KEBAB, SIZE_X, SIZE_Z, floorAt, obstructed, perch } from './map.js';

export const CAR = {
  hp: 200, blast: { radius: 6, damage: 90 }, // comme l'hélico, elle explose à 0
  r: 1.35, h: 1.8, step: 0.4, // collisions
  speed: 22, reverse: 8, accel: 13, brake: 30, reach: 3.5,
  flat: 3000, crush: 3, // un piéton écrasé reste aplati 3 s ; crush : vitesse minimale pour écraser
  max: 12, // au-delà, la plus ancienne voiture vide laisse sa place
};

// Le patron, derrière son comptoir, et les places devant la terrasse.
export const VENDOR = { x: KEBAB.x + 11.2, y: 0, z: KEBAB.z + 5.5, reach: 4.5 };
export const PARKING = [10, 16, 4, 22, -2, 28].map((x) => ({ x: KEBAB.x + x, y: 0, z: KEBAB.z + 22, yaw: -Math.PI / 2 }));

const RING = [[0, 0], ...Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4) * CAR.r, Math.sin(i * Math.PI / 4) * CAR.r])];
export const carFloor = (x, z, max) => Math.max(...RING.map(([a, b]) => floorAt(x + a, z + b, max)));
export const carBlocked = (x, y, z) => RING.some(([a, b]) => perch(x + a, y, z + b) || obstructed(x + a, z + b, y + CAR.step, y + CAR.h));

// Position du conducteur (ses pieds), dans le siège.
export const carSeat = (c) => ({ x: c.x, y: c.y + 0.55, z: c.z });

// Cibles pour les tirs : avant, milieu et arrière. Le conducteur dépasse, on peut donc aussi le viser.
export const carBoxes = (c) => [[-1.7, 1.1, 0.8], [0, 1.1, 1.1], [1.6, 1.9, 0.8]].map(([back, h, r]) =>
  ({ x: c.x + Math.sin(c.yaw) * back, y: c.y + 0.3, z: c.z + Math.cos(c.yaw) * back, r, h, car: c }));

// Vrai si la voiture roule sur ce joueur.
export function runsOver(c, p) {
  if (Math.abs(c.v) < CAR.crush || p.y - c.y > 1 || c.y - p.y > 1) return false;
  const dx = p.x - c.x, dz = p.z - c.z, sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
  return Math.abs(dx * sin + dz * cos) < 2.7 && Math.abs(dx * cos - dz * sin) < 1.3;
}

// ---------- Chocs entre voitures ----------
const LOBES = [-1.35, 1.35], LOBE_R = 1.2; // chaque voiture est faite de deux disques

// Contact le plus profond entre deux voitures : direction de b vers a et profondeur, ou null.
export function carHit(a, b) {
  if (Math.abs(a.y - b.y) > 1.8) return null;
  let best = null;
  for (const p of LOBES) for (const q of LOBES) {
    const dx = a.x + Math.sin(a.yaw) * p - b.x - Math.sin(b.yaw) * q, dz = a.z + Math.cos(a.yaw) * p - b.z - Math.cos(b.yaw) * q;
    const d = Math.hypot(dx, dz), depth = 2 * LOBE_R - d;
    if (depth > 0.001 && depth > (best?.depth ?? 0)) best = d > 0.01 ? { x: dx / d, z: dz / d, depth } : { x: 1, z: 0, depth };
  }
  return best;
}

// Repousse c hors des autres voitures. Renvoie l'élan à transmettre à chacune : [{ car, px, pz }].
function bounce(c, others, from) {
  const hits = [];
  for (const o of others) {
    const n = carHit(c, o);
    if (!n) continue;
    const dot = -Math.sin(c.yaw) * n.x - Math.cos(c.yaw) * n.z;
    const roll = Math.min(0, c.v * dot), slide = Math.min(0, c.px * n.x + c.pz * n.z); // vitesses vers l'autre
    c.v -= 1.2 * roll * dot;
    c.px -= 1.2 * slide * n.x; c.pz -= 1.2 * slide * n.z;
    const push = 0.9 * (roll + slide);
    if (push) hits.push({ car: o, px: n.x * push, pz: n.z * push });
    if (!carBlocked(c.x + n.x * n.depth, c.y, c.z)) c.x += n.x * n.depth;
    if (!carBlocked(c.x, c.y, c.z + n.z * n.depth)) c.z += n.z * n.depth;
  }
  // Coincée entre une voiture et un mur : elle reste où elle était.
  const deep = (p) => Math.max(0, ...others.map((o) => carHit(p, o)?.depth ?? 0));
  if (hits.length && deep(c) > deep(from) + 0.01) { Object.assign(c, from); c.v = 0; }
  return hits;
}

// Pousse une voiture, sans dépasser sa vitesse maximale.
export function nudge(c, px, pz) {
  c.px += px; c.pz += pz;
  const k = Math.min(1, CAR.speed / (Math.hypot(c.px, c.pz) || 1));
  c.px *= k; c.pz *= k;
}

// Avance la voiture : f = accélérer (1) ou reculer (-1), s = volant (1 = droite), brake = frein.
// others = les autres voitures ; renvoie les chocs (voir bounce). px, pz : glissade après un choc.
export function stepCar(c, { f, s, brake }, dt, others = []) {
  const from = { x: c.x, y: c.y, z: c.z, yaw: c.yaw };
  const grounded = c.y <= carFloor(c.x, c.z, c.y + CAR.step) + 0.02;
  c.steer += (s - c.steer) * (1 - Math.exp(-9 * dt));
  if (grounded) {
    const slow = (k) => { c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), k * dt); };
    if (brake) slow(CAR.brake);
    else if (f && c.v * f < 0) slow(CAR.brake); // freine avant de repartir dans l'autre sens
    else if (f) c.v = Math.max(-CAR.reverse, Math.min(CAR.speed, c.v + f * CAR.accel * dt));
    else slow(5);
    // Il faut rouler pour tourner, et on tourne moins serré à grande vitesse.
    c.yaw -= c.steer * Math.sign(c.v) * Math.min(1, Math.abs(c.v) / 5) * 2.3 / (1 + Math.abs(c.v) / 28) * dt;
  }

  const edge = CELL + CAR.r, dx = -Math.sin(c.yaw) * c.v * dt, dz = -Math.cos(c.yaw) * c.v * dt;
  const grip = Math.exp(-2.5 * dt);
  c.px *= grip; c.pz *= grip;
  if (Math.hypot(c.px, c.pz) < 0.05) c.px = c.pz = 0;
  const x = Math.max(edge, Math.min(SIZE_X - edge, c.x + dx + c.px * dt));
  const hitX = carBlocked(x, c.y, c.z);
  if (!hitX) c.x = x; else c.px *= -0.3;
  const z = Math.max(edge, Math.min(SIZE_Z - edge, c.z + dz + c.pz * dt));
  const hitZ = carBlocked(c.x, c.y, z);
  if (!hitZ) c.z = z; else c.pz *= -0.3;
  // Un choc de face arrête la voiture, un frottement la ralentit.
  const lost = (hitX ? Math.abs(dx) : 0) + (hitZ ? Math.abs(dz) : 0);
  if (lost) c.v *= 1 - Math.min(1, lost / (Math.abs(dx) + Math.abs(dz) || 1)) * Math.min(1, 12 * dt);

  const floor = carFloor(c.x, c.z, c.y + CAR.step);
  c.vy -= 24 * dt;
  c.y += c.vy * dt;
  if (c.y <= floor || (grounded && c.y - floor < CAR.step)) { c.y = floor; c.vy = 0; }
  return bounce(c, others, from);
}
