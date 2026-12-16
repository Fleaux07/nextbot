// Corps d'un joueur : collisions avec la map et projection en l'air (partagé avec les tests).
import { floorAt, obstructed, outside, perch, spans } from './map.js';

export const RADIUS = 0.4, HEIGHT = 1.75;
const corners = (x, z) => [[x - RADIUS, z - RADIUS], [x + RADIUS, z - RADIUS], [x - RADIUS, z + RADIUS], [x + RADIUS, z + RADIUS]];

// Sol sous le corps, sans dépasser max.
export const floorUnder = (x, z, max) => Math.max(...corners(x, z).map(([a, b]) => floorAt(a, b, max)));
// Plafond le plus bas au-dessus du corps.
export const roofOver = (x, y, z) => Math.min(...corners(x, z).flatMap(([a, b]) => spans(a, b)).map(([lo]) => lo).filter((lo) => lo >= y + HEIGHT - 0.01));
// Vrai si le corps ne tient pas ici. On peut passer au-dessus des murs, mais pas sortir de la map.
export const blocked = (x, y, z, step) => corners(x, z).some(([a, b]) => outside(a, b) || obstructed(a, b, y + step, y + HEIGHT));

// ---------- Marche, saut et vol ----------
const GRAVITY = 24, STEP = 0.5; // STEP : hauteur franchie en marchant (escaliers, héliport)
const AIR = 13, SLIDE = 7; // contrôle pendant un vol au RPG (m/s²), vitesse de glissade

// Les bots ne vont pas sur les murs ni sur certains toits : un joueur qui s'y pose glisse vers le bord le plus proche.
export function slideOff(b) {
  const perched = (x, z) => corners(x, z).some(([a, c]) => perch(a, b.y, c));
  if (!perched(b.x, b.z)) return null;
  let best = null, bestD = Infinity;
  for (let i = 0; i < 16; i++) {
    const x = Math.cos(i * Math.PI / 8), z = Math.sin(i * Math.PI / 8);
    for (let d = 0.25; d < Math.min(bestD, 24); d += 0.25) {
      if (blocked(b.x + x * d, b.y, b.z + z * d, STEP)) break;
      if (!perched(b.x + x * d, b.z + z * d)) { best = { x, z }; bestD = d; break; }
    }
  }
  return best ?? { x: 1, z: 0 };
}

// Avance un joueur. vx, vz : vitesse voulue ; jump : vitesse de saut, 0 sinon.
// b.fly = { vx, vz } : propulsé par une explosion, il garde son élan et ne se dirige que légèrement.
export function walk(b, { vx, vz, jump }, dt) {
  const step = b.grounded ? STEP : 0.1;
  const slide = b.grounded ? slideOff(b) : null;
  if (slide) { vx = slide.x * SLIDE; vz = slide.z * SLIDE; jump = 0; }
  if (b.fly) {
    const max = Math.max(8, Math.hypot(b.fly.vx, b.fly.vz)), len = Math.hypot(vx, vz) || 1;
    vx = b.fly.vx + (vx / len) * AIR * dt; vz = b.fly.vz + (vz / len) * AIR * dt;
    const k = Math.min(1, max / (Math.hypot(vx, vz) || 1));
    vx *= k; vz *= k;
    b.fly = { vx, vz };
  }
  if (!blocked(b.x + vx * dt, b.y, b.z, step)) b.x += vx * dt; else if (b.fly) b.fly.vx = 0;
  if (!blocked(b.x, b.y, b.z + vz * dt, step)) b.z += vz * dt; else if (b.fly) b.fly.vz = 0;

  const jumps = b.grounded && jump > 0;
  if (jumps) b.vy = jump;
  const floor = floorUnder(b.x, b.z, b.y + step);
  b.vy -= GRAVITY * dt;
  let y = b.y + b.vy * dt;
  if (b.vy > 0) { // tête contre un plafond
    const roof = roofOver(b.x, b.y, b.z);
    if (y + HEIGHT > roof) { y = roof - HEIGHT; b.vy = 0; }
  }
  // En descendant un escalier, on reste collé aux marches.
  const stick = b.grounded && !jumps && b.y - floor < STEP;
  b.y = y;
  b.grounded = stick || b.y <= floor;
  if (b.grounded) { b.y = floor; b.vy = 0; b.fly = null; }
}

// Propulse un joueur : l'élan s'ajoute à sa vitesse du moment.
export function launch(b, { vx, vy, vz }, speed = { vx: 0, vz: 0 }) {
  const from = b.fly ?? speed;
  b.fly = { vx: from.vx + vx, vz: from.vz + vz };
  b.vy = Math.max(0, b.vy) + vy;
  b.grounded = false;
}

// Sort un joueur pris dans un mur qui vient de se reconstruire.
export function unstick(b) {
  if (!blocked(b.x, b.y, b.z, 0.1)) return;
  for (let d = 0.25; d < 10; d += 0.25) for (let i = 0; i < 16; i++) {
    const x = b.x + Math.cos(i * Math.PI / 8) * d, z = b.z + Math.sin(i * Math.PI / 8) * d;
    if (!blocked(x, b.y, z, 0.1)) { b.x = x; b.z = z; return; }
  }
}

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
