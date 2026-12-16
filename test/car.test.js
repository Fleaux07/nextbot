import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR, PARKING, VENDOR, carBlocked, carBoxes, carHit, nudge, runsOver, stepCar } from '../public/car.js';
import { exitSpot } from '../public/heli.js';
import { obstructed, toCell, cellAt } from '../public/map.js';

const garee = (i = 0) => ({ ...PARKING[i], v: 0, vy: 0, px: 0, pz: 0, steer: 0 });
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

test('deux voitures ne se traversent pas, et celle qui est percutée est poussée', () => {
  const a = garee(), b = { ...garee(), x: a.x + 12 }, depart = b.x;
  for (let t = 0; t < 4; t += 0.02) {
    for (const h of stepCar(a, { f: 1, s: 0, brake: false }, 0.02, [b])) nudge(h.car, h.px, h.pz);
    stepCar(b, { f: 0, s: 0, brake: true }, 0.02, [a]);
    assert.ok((carHit(a, b)?.depth ?? 0) < 0.4);
    assert.equal(carBlocked(b.x, b.y, b.z), false);
  }
  assert.ok(b.x > depart + 3);
  assert.ok(a.x < b.x);
});

test('une voiture lancée rebondit sur une voiture qui ne bouge pas', () => {
  const a = garee(), b = { ...garee(), x: a.x + 12 };
  let choc = 0;
  for (let t = 0; t < 2; t += 0.02) for (const h of stepCar(a, { f: 1, s: 0, brake: false }, 0.02, [b])) choc = Math.max(choc, h.px);
  assert.ok(choc > 5);
  assert.ok(b.x - a.x > 4.9);
});

test('les tirs touchent la carrosserie, et la tête du conducteur dépasse', () => {
  const zones = carBoxes(garee());
  assert.ok(zones.every((z) => z.car && z.y + z.h < 2.35));
});

test('la voiture écrase un piéton sur son passage, seulement si elle roule', () => {
  const c = { ...garee(), v: 10 }, devant = { x: c.x + 2, y: 0, z: c.z }; // elle roule vers +x
  assert.equal(runsOver(c, devant), true);
  assert.equal(runsOver({ ...c, v: 0 }, devant), false);
  assert.equal(runsOver(c, { ...devant, z: c.z + 2 }), false); // à côté
  assert.equal(runsOver(c, { ...devant, x: c.x + 4 }), false); // trop loin devant
  assert.equal(runsOver(c, { ...devant, y: 2 }), false); // il saute par-dessus
});
