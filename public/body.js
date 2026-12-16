// Corps d'un joueur : collisions avec la map et projection en l'air (partagé avec les tests).
import { floorAt, obstructed, perch, spans } from './map.js';

export const RADIUS = 0.4, HEIGHT = 1.75;
const corners = (x, z) => [[x - RADIUS, z - RADIUS], [x + RADIUS, z - RADIUS], [x - RADIUS, z + RADIUS], [x + RADIUS, z + RADIUS]];

// Sol sous le corps, sans dépasser max.
export const floorUnder = (x, z, max) => Math.max(...corners(x, z).map(([a, b]) => floorAt(a, b, max)));
// Plafond le plus bas au-dessus du corps.
export const roofOver = (x, y, z) => Math.min(...corners(x, z).flatMap(([a, b]) => spans(a, b)).map(([lo]) => lo).filter((lo) => lo >= y + HEIGHT - 0.01));
// On ne peut pas atterrir là où les bots ne vont pas (dessus des murs, abri du toit) : ces endroits bloquent à toute hauteur.
export const blocked = (x, y, z, step) => corners(x, z).some(([a, b]) => perch(a, y, b) || obstructed(a, b, y + step, y + HEIGHT));

// ---------- Corps projeté ----------
export const THROW = { speed: 14, up: 10.5, gravity: 20, max: 4.5 }; // max : durée maximale, en secondes

// Corps projeté dans la direction (dx, dz).
export const throwBody = ({ x, y, z }, dx, dz) => ({ x, y, z, vx: dx * THROW.speed, vy: THROW.up, vz: dz * THROW.speed, age: 0, still: 0, grounded: false });

// Assez de place pour tenir debout, même si le sol monte (escalier).
const fits = (x, y, z) => !blocked(x, Math.max(y, floorUnder(x, z, y + 0.15)), z, 0.15);

// Avance le corps, avec ses rebonds. Renvoie true quand il peut se relever.
export function stepThrown(b, dt) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.vx, b.vy, b.vz) * dt / 0.2)), s = dt / n;
  for (let i = 0; i < n; i++) {
    b.vy -= THROW.gravity * s;
    if (!fits(b.x + b.vx * s, b.y, b.z)) b.vx *= -0.45; else b.x += b.vx * s;
    if (!fits(b.x, b.y, b.z + b.vz * s)) b.vz *= -0.45; else b.z += b.vz * s;
    let y = b.y + b.vy * s;
    const roof = roofOver(b.x, b.y, b.z);
    if (b.vy > 0 && y + HEIGHT > roof) { y = roof - HEIGHT; b.vy *= -0.3; }
    const floor = floorUnder(b.x, b.z, b.y + 0.15);
    b.grounded = y <= floor;
    if (b.grounded) {
      y = floor;
      b.vy = b.vy < -4 ? b.vy * -0.35 : 0;
      const slide = Math.exp(-4 * s);
      b.vx *= slide; b.vz *= slide;
    }
    b.y = y;
  }
  b.age += dt;
  b.still = b.grounded && Math.hypot(b.vx, b.vz) < 1 ? b.still + dt : 0;
  return b.still > 0.6 || b.age > THROW.max;
}
