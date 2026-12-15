import test from 'node:test';
import assert from 'node:assert/strict';
import { blastDamage, castShot, createGrenade, direction, stepGrenade } from '../combat.js';
import { center, isWall, toCell } from '../public/map.js';
import { SPOTS, WEAPONS } from '../public/weapons.js';

const cible = (cx, cz) => ({ x: center(cx), y: 0, z: center(cz), r: 0.5, h: 1.8 });
const oeil = (cx, cz) => ({ x: center(cx), y: 1.65, z: center(cz) });
const EST = direction(-Math.PI / 2, 0);

test('les armes apparaissent hors des murs', () => {
  for (const [type, cx, cz] of SPOTS) {
    assert.ok(WEAPONS[type]);
    assert.equal(isWall(cx, cz), false, `${type} en ${cx},${cz}`);
  }
});

test('une balle touche la cible la plus proche', () => {
  const proche = cible(5, 1), loin = cible(9, 1);
  assert.equal(castShot(oeil(1, 1), EST, [loin, proche]).hit, proche);
});

test('une balle est arrêtée par un mur', () => {
  assert.equal(castShot(oeil(1, 2), EST, [cible(7, 2)]).hit, null);
});

test('une balle passe au-dessus d’une cible si on vise trop haut', () => {
  assert.equal(castShot(oeil(1, 1), direction(-Math.PI / 2, 0.3), [cible(5, 1)]).hit, null);
});

test('une grenade explose après 2 secondes sans traverser les murs', () => {
  const g = createGrenade(oeil(1, 2), EST);
  let temps = 0;
  while (!stepGrenade(g, 0.05, [])) {
    temps += 0.05;
    assert.equal(isWall(toCell(g.x), toCell(g.z)) && g.y < 6, false);
    assert.ok(g.y > 0);
  }
  assert.ok(temps > 1.9 && temps < 2.1);
});

test('une grenade explose au contact d’une cible', () => {
  const g = createGrenade(oeil(1, 1), EST);
  let temps = 0;
  while (!stepGrenade(g, 0.05, [cible(3, 1)])) temps += 0.05;
  assert.ok(temps < 1);
});

test('une explosion blesse selon la distance, pas à travers un mur', () => {
  const g = { x: center(1), y: 0.2, z: center(1) };
  const pres = blastDamage(g, cible(1, 1), 6.5, 160);
  const moyen = blastDamage(g, cible(2, 1), 6.5, 160);
  assert.ok(pres > moyen && moyen > 0);
  assert.equal(blastDamage(g, cible(9, 1), 6.5, 160), 0);
  assert.equal(blastDamage({ x: center(1) + 1.5, y: 0.2, z: center(2) }, cible(3, 3), 20, 160), 0);
});
