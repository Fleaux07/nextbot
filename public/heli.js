// Hélicoptère : réglages, vol et collisions (partagé entre le serveur et le client).
import { CELL, HELIPAD, SIZE_X, SIZE_Z, floorAt, obstructed, perch, spans } from './map.js';

export const HELI = {
  hp: 400, respawn: 20000, // ms avant son retour sur l'héliport après une explosion
  idle: 45000, // ms : abandonné ailleurs que sur l'héliport, il y retourne
  r: 2.6, h: 2.9, // collisions
  speed: 20, climb: 9, ceiling: 38, reach: 5,
  gun: { damage: 10, cooldown: 80, spread: 0.012 },
  blast: { radius: 7, damage: 90 },
};
export const HOME = { x: HELIPAD.x, y: HELIPAD.y, z: HELIPAD.z, yaw: Math.PI / 2 };

const RING = [[0, 0], ...Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4) * HELI.r, Math.sin(i * Math.PI / 4) * HELI.r])];
export const heliFloor = (x, z, max) => Math.max(...RING.map(([a, b]) => floorAt(x + a, z + b, max)));
export const heliBlocked = (x, y, z) => RING.some(([a, b]) => obstructed(x + a, z + b, y + 0.1, y + HELI.h));

// Place du pilote (les yeux à hauteur du pare-brise), et bout de la mitrailleuse.
export const seat = (h) => ({ x: h.x - Math.sin(h.yaw) * 1.7, y: h.y + 0.45, z: h.z - Math.cos(h.yaw) * 1.7 });
export const muzzle = (h) => ({ x: h.x - Math.sin(h.yaw) * 3.6, y: h.y + 0.68, z: h.z - Math.cos(h.yaw) * 3.6 });

// Cibles pour les tirs : nez, cabine et queue, en cylindres.
export const hitboxes = (h) => [[-2.2, 0.5, 2, 1.3], [0, 0, 2.9, 1.5], [2.8, 1, 1.4, 0.8], [4.8, 0.8, 1.9, 0.8]].map(([back, y, height, r]) =>
  ({ x: h.x + Math.sin(h.yaw) * back, y: h.y + y, z: h.z + Math.cos(h.yaw) * back, r, h: height, heli: true }));

// Avance l'hélico d'après les commandes du pilote : f = avant, s = droite, u = montée (-1 à 1), yaw = cap voulu.
export function stepHeli(h, { f, s, u, yaw }, dt) {
  const ease = (from, to, k) => from + (to - from) * (1 - Math.exp(-k * dt));
  const landed = h.y <= heliFloor(h.x, h.z, h.y + 0.1) + 0.02 && u <= 0;
  const sin = Math.sin(h.yaw), cos = Math.cos(h.yaw), v = landed ? 0 : HELI.speed;
  h.yaw += Math.atan2(Math.sin(yaw - h.yaw), Math.cos(yaw - h.yaw)) * (1 - Math.exp(-5 * dt));
  h.vx = ease(h.vx, (-sin * f + cos * s) * v, landed ? 8 : 1.8);
  h.vz = ease(h.vz, (-cos * f - sin * s) * v, landed ? 8 : 1.8);
  h.vy = ease(h.vy, u * HELI.climb, 3);

  const edge = CELL + HELI.r + 0.1;
  const x = Math.max(edge, Math.min(SIZE_X - edge, h.x + h.vx * dt));
  if (heliBlocked(x, h.y, h.z)) h.vx = 0; else h.x = x;
  const z = Math.max(edge, Math.min(SIZE_Z - edge, h.z + h.vz * dt));
  if (heliBlocked(h.x, h.y, z)) h.vz = 0; else h.z = z;

  const floor = heliFloor(h.x, h.z, h.y + 0.1);
  let top = HELI.ceiling;
  for (const [a, b] of RING) for (const [lo] of spans(h.x + a, h.z + b)) if (lo >= h.y + HELI.h - 0.01) top = Math.min(top, lo - HELI.h);
  const y = h.y + h.vy * dt;
  h.y = Math.max(floor, Math.min(top, y));
  if (h.y !== y) h.vy = 0;

  // Inclinaison selon la vitesse vers l'avant et sur le côté.
  h.pitch = ease(h.pitch, landed ? 0 : (h.vx * sin + h.vz * cos) * 0.014, 5);
  h.roll = ease(h.roll, landed ? 0 : -(h.vx * cos - h.vz * sin) * 0.018, 5);
}

// Où poser le pilote qui descend : à côté de l'hélico, jamais dans un mur ni sur un perchoir hors de portée des bots.
export function exitSpot(h) {
  for (const dist of [2.4, 3.2, 0]) for (let i = 0; i < 8; i++) {
    const a = h.yaw + Math.PI + (i * Math.PI) / 4;
    const x = h.x + Math.cos(a) * dist, z = h.z - Math.sin(a) * dist;
    const free = [-0.45, 0.45].every((ox) => [-0.45, 0.45].every((oz) =>
      !perch(x + ox, h.y, z + oz) && !obstructed(x + ox, z + oz, h.y + 0.1, h.y + 1.8)));
    if (free) return { x, y: h.y, z };
  }
  return null;
}
