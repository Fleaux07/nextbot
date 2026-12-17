// Calculs de tir et de grenade (sans réseau, donc faciles à tester).
import { RAID } from './public/events.js';
import { SIZE_X, SIZE_Z, solid } from './public/map.js';

const RANGE = 90;
const GRAVITY = 16;
const FUSE = 2; // secondes avant explosion

export function direction(yaw, pitch, spread = 0) {
  const a = yaw + (Math.random() - 0.5) * 2 * spread;
  const b = pitch + (Math.random() - 0.5) * 2 * spread;
  return { x: -Math.sin(a) * Math.cos(b), y: Math.sin(b), z: -Math.cos(a) * Math.cos(b) };
}

const along = (o, d, t) => ({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });

// Distance avant de toucher un mur, une caisse ou le sol.
export function rayMap(o, d, max = RANGE) {
  for (let t = 0; t < max; t += 0.1) {
    const p = along(o, d, t);
    if (p.y <= 0 || solid(p.x, p.y, p.z)) return t;
  }
  return max;
}

// Distance avant d'entrer dans un cylindre vertical { x, y, z, r, h }, ou Infinity.
export function rayCylinder(o, d, c) {
  let from = 0, to = Infinity;
  const ox = o.x - c.x, oz = o.z - c.z;
  const A = d.x * d.x + d.z * d.z, B = ox * d.x + oz * d.z, C = ox * ox + oz * oz - c.r * c.r;
  if (A < 1e-9) {
    if (C > 0) return Infinity;
  } else {
    const disc = B * B - A * C;
    if (disc < 0) return Infinity;
    from = Math.max(from, (-B - Math.sqrt(disc)) / A);
    to = Math.min(to, (-B + Math.sqrt(disc)) / A);
  }
  if (Math.abs(d.y) < 1e-9) {
    if (o.y < c.y || o.y > c.y + c.h) return Infinity;
  } else {
    const a = (c.y - o.y) / d.y, b = (c.y + c.h - o.y) / d.y;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from <= to ? from : Infinity;
}

// Première cible touchée par une balle (null si elle finit dans le décor).
export function castShot(o, d, targets, range = RANGE) {
  let dist = rayMap(o, d, range), hit = null;
  for (const c of targets) {
    const t = rayCylinder(o, d, c);
    if (t < dist) { dist = t; hit = c; }
  }
  return { hit, end: along(o, d, dist) };
}

// Coup porté au corps à corps : la cible la plus proche devant le joueur, à portée et sans mur entre les deux.
export function meleeHit(eye, yaw, targets, reach) {
  let best = null, bestD = reach;
  for (const c of targets) {
    const dx = c.x - eye.x, dz = c.z - eye.z, len = Math.hypot(dx, dz), d = len - c.r;
    if (d > bestD || c.y > eye.y + 0.8 || c.y + c.h < eye.y - 1.8) continue;
    if (len > 0.7 && (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / len < 0.6) continue;
    const y = Math.min(Math.max(eye.y, c.y + 0.3), c.y + c.h) - eye.y, far = Math.hypot(len, y) || 1;
    if (rayMap(eye, { x: dx / far, y: y / far, z: dz / far }, far) < far - c.r - 0.1) continue;
    best = c; bestD = d;
  }
  return best;
}

export function createGrenade(o, d) {
  return { x: o.x, y: o.y, z: o.z, vx: d.x * 24, vy: d.y * 24 + 3, vz: d.z * 24, age: 0 };
}

// Avance une grenade (rebonds compris). Renvoie true quand elle doit exploser.
export function stepGrenade(g, dt, targets) {
  const n = 5, s = dt / n;
  for (let i = 0; i < n; i++) {
    g.age += s;
    g.vy -= GRAVITY * s;
    if (solid(g.x + g.vx * s, g.y, g.z)) g.vx *= -0.5; else g.x += g.vx * s;
    if (solid(g.x, g.y, g.z + g.vz * s)) g.vz *= -0.5; else g.z += g.vz * s;
    const y = g.y + g.vy * s;
    if (y <= 0.12 || solid(g.x, y, g.z)) { g.vy *= -0.45; g.vx *= 0.75; g.vz *= 0.75; } else g.y = y;
    if (g.age >= FUSE) return true;
    for (const c of targets)
      if (Math.hypot(g.x - c.x, g.z - c.z) < c.r + 0.15 && g.y >= c.y && g.y <= c.y + c.h) return true;
  }
  return false;
}

// ---------- Roquettes ----------
export function createRocket(o, d) {
  return { x: o.x, y: o.y, z: o.z, dx: d.x, dy: d.y, dz: d.z, age: 0 };
}

// Missile lâché du ciel, qui tombe à la verticale. Il avance comme une roquette.
export function createMissile(x, z) {
  const inside = (v, size) => Math.min(size - 1, Math.max(1, v));
  return createRocket({ x: inside(x, SIZE_X), y: RAID.y, z: inside(z, SIZE_Z) }, { x: 0, y: -1, z: 0 });
}

// Avance une roquette, tout droit. Renvoie true quand elle explose, juste devant ce qu'elle a touché.
export function stepRocket(r, dt, targets) {
  const n = Math.ceil(dt * 38 / 0.2), s = (dt * 38) / n;
  r.age += dt;
  for (let i = 0; i < n; i++) {
    const x = r.x + r.dx * s, y = r.y + r.dy * s, z = r.z + r.dz * s;
    if (y <= 0.05 || solid(x, y, z)) return true;
    r.x = x; r.y = y; r.z = z;
    if (targets.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 0.15 && y >= c.y && y <= c.y + c.h)) return true;
  }
  return r.age > 3;
}

// Élan donné par une explosion à un joueur, ou null s'il est trop loin. Aux pieds, il part vers le haut.
export function blastPush(g, p, { radius, push }) {
  const dx = p.x - g.x, dy = p.y + 0.9 - g.y, dz = p.z - g.z, d = Math.hypot(dx, dy, dz) || 1;
  const k = 1 - Math.max(0, d - 0.9) / (radius - 0.9);
  if (k <= 0) return null;
  return { vx: (dx / d) * push * k, vy: Math.max(0, dy / d) * push * k + 3 * k, vz: (dz / d) * push * k };
}

// Dégâts d'une explosion sur une cible : moins forts avec la distance, nuls derrière un mur.
export function blastDamage(g, c, radius, damage) {
  const y = Math.min(Math.max(g.y, c.y + 0.3), c.y + c.h);
  const dx = c.x - g.x, dy = y - g.y, dz = c.z - g.z;
  const len = Math.hypot(dx, dy, dz);
  const dist = Math.max(0, len - c.r);
  if (dist >= radius) return 0;
  if (len > 0.2) {
    const d = { x: dx / len, y: dy / len, z: dz / len };
    if (rayMap({ x: g.x, y: g.y + 0.05, z: g.z }, d, len) < len - 0.15) return 0;
  }
  return Math.round(damage * (1 - dist / radius));
}

// ---------- Tomates ----------
const EYES_Y = 1.35; // hauteur des yeux du personnage

export function createTomato(o, d) {
  return { x: o.x, y: o.y, z: o.z, vx: d.x * 18, vy: d.y * 18 + 1, vz: d.z * 18, age: 0 };
}

// Avance une tomate. Renvoie null tant qu'elle vole, sinon { body, eyes } : ce qu'elle a touché.
export function stepTomato(t, dt, target) {
  const n = 10, s = dt / n;
  for (let i = 0; i < n; i++) {
    t.age += s;
    t.vy -= 8 * s;
    t.x += t.vx * s; t.y += t.vy * s; t.z += t.vz * s;
    if (target) {
      const dx = t.x - target.x, dz = t.z - target.z, dist = Math.hypot(dx, dz);
      const h = t.y - target.y;
      if (dist < 0.5 && h > 0 && h < 1.8) {
        // Les yeux sont devant : la tomate doit arriver de face et à la bonne hauteur.
        const front = (-Math.sin(target.yaw) * dx - Math.cos(target.yaw) * dz) / (dist || 1);
        return { body: true, eyes: front > 0.6 && Math.abs(h - EYES_Y) < 0.22 };
      }
    }
    if (t.y <= 0 || solid(t.x, t.y, t.z) || t.age > 3) return { body: false, eyes: false };
  }
  return null;
}
