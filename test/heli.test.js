import test from 'node:test';
import assert from 'node:assert/strict';
import { HELI, HOME, exitSpot, heliBlocked, heliFloor, stepHeli } from '../public/heli.js';
import { BUILDING, COLS, SIZE_X, center, perch } from '../public/map.js';

const neuf = (o) => ({ ...HOME, vx: 0, vy: 0, vz: 0, pitch: 0, roll: 0, ...o });
const voler = (h, commandes, secondes) => {
  for (let t = 0; t < secondes; t += 0.02) {
    stepHeli(h, { f: 0, s: 0, u: 0, yaw: h.yaw, ...commandes }, 0.02);
    assert.equal(heliBlocked(h.x, h.y, h.z), false);
  }
};

test('l’hélico est posé sur l’héliport et n’avance pas au sol', () => {
  const h = neuf();
  assert.equal(heliFloor(h.x, h.z, h.y + 0.1), h.y);
  voler(h, { f: 1 }, 1);
  assert.ok(Math.hypot(h.x - HOME.x, h.z - HOME.z) < 0.01);
});

test('l’hélico décolle, reste sous le plafond et dans la map', () => {
  const h = neuf();
  voler(h, { u: 1 }, 5);
  assert.equal(h.y, HELI.ceiling);
  voler(h, { f: 1, yaw: -Math.PI / 2 }, 10);
  assert.ok(h.x > BUILDING.x1 && h.x < SIZE_X - 4);
});

test('l’hélico ne traverse pas l’immeuble et se repose sur le toit', () => {
  const h = neuf({ x: BUILDING.x1 + 6, y: 12, z: BUILDING.z0 + 16, yaw: Math.PI / 2 });
  voler(h, { f: 1, u: 0.01 }, 4);
  assert.ok(h.x > BUILDING.x1 + HELI.r - 0.1);
  const toit = neuf({ y: 30 });
  voler(toit, { u: -1 }, 3);
  assert.equal(toit.y, HOME.y);
});

test('on descend à côté de l’hélico, jamais sur un mur', () => {
  const sol = exitSpot(neuf());
  assert.ok(Math.hypot(sol.x - HOME.x, sol.z - HOME.z) > 2);
  for (let cx = 1; cx < COLS - 1; cx++) for (let cz = 1; cz < COLS - 1; cz++) {
    const lieu = exitSpot(neuf({ x: center(cx), y: 30, z: center(cz) }));
    if (lieu) assert.equal(perch(lieu.x, lieu.y, lieu.z), false);
  }
});
