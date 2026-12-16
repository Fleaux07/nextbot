import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR, PARKING, VENDOR, carBlocked, stepCar } from '../public/car.js';
import { exitSpot } from '../public/heli.js';
import { obstructed, toCell, cellAt } from '../public/map.js';

const garee = (i = 0) => ({ ...PARKING[i], v: 0, vy: 0, steer: 0 });
const rouler = (c, commandes, secondes) => {
  for (let t = 0; t < secondes; t += 0.02) {
    stepCar(c, { f: 0, s: 0, brake: false, ...commandes }, 0.02);
    assert.equal(carBlocked(c.x, c.y, c.z), false);
  }
};

test('le patron est dans le kebab et les places de parking sont libres', () => {
  assert.equal(cellAt(toCell(VENDOR.x), toCell(VENDOR.z)), 'K');
  assert.equal(obstructed(VENDOR.x, VENDOR.z, 0.1, 1.8), false);
  for (const p of PARKING) {
    assert.equal(carBlocked(p.x, p.y, p.z), false);
    assert.ok(exitSpot(p));
  }
});

test('la voiture accélère tout droit, freine et recule', () => {
  const c = garee();
  rouler(c, { f: 1 }, 1);
  assert.ok(c.x > PARKING[0].x + 4 && Math.abs(c.z - PARKING[0].z) < 0.01);
  rouler(c, { brake: true }, 1);
  assert.equal(c.v, 0);
  rouler(c, { f: -1 }, 1);
  assert.ok(c.v < 0 && c.v >= -CAR.reverse);
});

test('la voiture tourne seulement quand elle roule', () => {
  const c = garee();
  rouler(c, { s: 1 }, 0.5);
  assert.equal(c.yaw, PARKING[0].yaw);
  rouler(c, { f: 1, s: 1 }, 1);
  assert.ok(c.yaw < PARKING[0].yaw); // vers la droite
});

test('un mur arrête la voiture, même lancée à fond', () => {
  const c = garee();
  rouler(c, { f: 1 }, 12);
  assert.ok(c.v < 5);
});
