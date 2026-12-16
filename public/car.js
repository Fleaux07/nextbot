// Banana car : réglages, conduite et collisions (partagé entre le serveur et le client).
import { CELL, KEBAB, SIZE_X, SIZE_Z, floorAt, obstructed, perch } from './map.js';

export const CAR = {
  r: 1.35, h: 1.8, step: 0.4, // collisions
  speed: 22, reverse: 8, accel: 13, brake: 30, reach: 3.5,
  idle: 45000, // ms : une voiture abandonnée disparaît
  delay: 10000, // ms entre deux demandes au patron
  max: 12,
};

// Le patron, derrière son comptoir, et les places devant la terrasse.
export const VENDOR = { x: KEBAB.x + 11.2, y: 0, z: KEBAB.z + 5.5, reach: 4.5 };
export const PARKING = [10, 16, 4, 22, -2, 28].map((x) => ({ x: KEBAB.x + x, y: 0, z: KEBAB.z + 22, yaw: -Math.PI / 2 }));

const RING = [[0, 0], ...Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4) * CAR.r, Math.sin(i * Math.PI / 4) * CAR.r])];
export const carFloor = (x, z, max) => Math.max(...RING.map(([a, b]) => floorAt(x + a, z + b, max)));
export const carBlocked = (x, y, z) => RING.some(([a, b]) => perch(x + a, y, z + b) || obstructed(x + a, z + b, y + CAR.step, y + CAR.h));

// Position du conducteur (ses pieds), dans le siège.
export const carSeat = (c) => ({ x: c.x, y: c.y + 0.55, z: c.z });

// Avance la voiture : f = accélérer (1) ou reculer (-1), s = volant (1 = droite), brake = frein.
export function stepCar(c, { f, s, brake }, dt) {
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
  const x = Math.max(edge, Math.min(SIZE_X - edge, c.x + dx));
  const hitX = carBlocked(x, c.y, c.z);
  if (!hitX) c.x = x;
  const z = Math.max(edge, Math.min(SIZE_Z - edge, c.z + dz));
  const hitZ = carBlocked(c.x, c.y, z);
  if (!hitZ) c.z = z;
  // Un choc de face arrête la voiture, un frottement la ralentit.
  const lost = (hitX ? Math.abs(dx) : 0) + (hitZ ? Math.abs(dz) : 0);
  if (lost) c.v *= 1 - Math.min(1, lost / (Math.abs(dx) + Math.abs(dz) || 1)) * Math.min(1, 12 * dt);

  const floor = carFloor(c.x, c.z, c.y + CAR.step);
  c.vy -= 24 * dt;
  c.y += c.vy * dt;
  if (c.y <= floor || (grounded && c.y - floor < CAR.step)) { c.y = floor; c.vy = 0; }
}
