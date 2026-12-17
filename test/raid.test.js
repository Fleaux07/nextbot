import test from 'node:test';
import assert from 'node:assert/strict';
import { blastDamage, createMissile, stepRocket } from '../combat.js';
import { RAID } from '../public/events.js';
import { COLS, HELIPAD, ROWS, SIZE_X, SIZE_Z, WALL_H, cellAt, center, solid } from '../public/map.js';

const lache = (x, z, cibles = []) => {
  const m = createMissile(x, z);
  let t = 0;
  while (!stepRocket(m, 0.05, cibles)) t += 0.05;
  return { m, t };
};
const joueur = (x, z, y = 0) => ({ x, y, z, r: 0.5, h: 1.8 });
const cases = [];
for (let z = 0; z < ROWS; z++) for (let x = 0; x < COLS; x++) cases.push([x, z]);
// Rue dégagée : aucun mur autour.
const [rx, rz] = cases.find(([x, z]) => [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => cellAt(x + i, z + j) === '.')));

test('un missile lâché du ciel atteint le sol partout où c’est dégagé', () => {
  for (const [x, z] of cases.filter(([x, z]) => cellAt(x, z) === '.')) {
    const { m } = lache(center(x), center(z));
    assert.ok(m.y < 0.3, `case ${x},${z} : arrêté à ${m.y}`);
  }
});

test('un joueur touché par le souffle est pris, un joueur plus loin non', () => {
  const x = center(rx), z = center(rz), { m } = lache(x, z);
  assert.ok(blastDamage(m, joueur(x, z), RAID.radius, RAID.damage) > 0);
  assert.ok(blastDamage(m, joueur(x + RAID.radius - 0.5, z), RAID.radius, RAID.damage) > 0);
  assert.equal(blastDamage(m, joueur(x + RAID.radius + 1, z), RAID.radius, RAID.damage), 0);
});

test('le toit de l’immeuble protège ceux qui sont en dessous, pas ceux qui sont dessus', () => {
  const { x, z, y } = HELIPAD, { m } = lache(x, z);
  assert.ok(m.y >= y - 0.5);
  assert.ok(blastDamage(m, joueur(x, z, y), RAID.radius, RAID.damage) > 0);
  assert.equal(blastDamage(m, joueur(x, z, 0), RAID.radius, RAID.damage), 0);
});

test('un missile visé hors de la map retombe dedans', () => {
  const m = createMissile(-500, 1e6);
  assert.ok(m.x >= 0 && m.x <= SIZE_X && m.z >= 0 && m.z <= SIZE_Z);
  assert.equal(solid(m.x, m.y, m.z), false);
  assert.ok(RAID.y > WALL_H);
});
