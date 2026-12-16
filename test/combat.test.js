import test from 'node:test';
import assert from 'node:assert/strict';
import { blastDamage, castShot, createGrenade, createTomato, direction, meleeHit, stepGrenade, stepTomato } from '../combat.js';
import { BUILDING, CEILING, FLOORS, KEBAB, obstructed, center as caseCentre, heightAt, isWall, solid, toCell } from '../public/map.js';
import { PICKUPS, SPOTS, WEAPONS } from '../public/weapons.js';

// Les cases sont comptées depuis l'ancien coin de la map, agrandie de 7 cases de chaque côté.
const center = (c) => caseCentre(c + 7);

const cible = (cx, cz) => ({ x: center(cx), y: 0, z: center(cz), r: 0.5, h: 1.8 });
const oeil = (cx, cz) => ({ x: center(cx), y: 1.65, z: center(cz) });
const EST = direction(-Math.PI / 2, 0);

test('les armes apparaissent hors des murs', () => {
  for (const [type, cx, cz] of SPOTS) {
    assert.ok(WEAPONS[type]);
    assert.equal(isWall(cx, cz), false, `${type} en ${cx},${cz}`);
  }
});

test('les medkits sont au sol et rien n’est superposé', () => {
  const medkits = PICKUPS.filter(([type]) => type === 'medkit');
  assert.ok(medkits.length > 0);
  for (const [, cx, cz] of medkits) assert.equal(heightAt(cx, cz), 0, `medkit en ${cx},${cz}`);
  assert.equal(new Set(PICKUPS.map(([, cx, cz]) => `${cx},${cz}`)).size, PICKUPS.length);
});

test('une balle touche la cible la plus proche', () => {
  const proche = cible(5, 1), loin = cible(9, 1);
  assert.equal(castShot(oeil(1, 1), EST, [loin, proche]).hit, proche);
});

test('le livre frappe la cible la plus proche, devant soi et à portée', () => {
  const a = { ...cible(1, 1), x: center(1) + 2 }, loin = { ...a, x: center(1) + 2.8 };
  const frapper = (cibles, yaw = -Math.PI / 2) => meleeHit(oeil(1, 1), yaw, cibles, WEAPONS.book.reach);
  assert.equal(frapper([loin, a]), a);
  assert.equal(frapper([a], Math.PI / 2), null); // dans le dos
  assert.equal(frapper([cible(2, 1)]), null); // trop loin
  const mur = { x: center(1) + 1.6, y: 1.65, z: center(2) };
  assert.equal(meleeHit(mur, -Math.PI / 2, [{ ...a, x: mur.x + 2.5, z: mur.z }], 10), null);
});

test('une balle est arrêtée par un mur', () => {
  assert.equal(castShot(oeil(1, 2), EST, [cible(7, 2)]).hit, null);
});

test('le sniper touche plus loin que les autres armes', () => {
  const loin = cible(27, 1);
  assert.equal(castShot(oeil(1, 1), EST, [loin]).hit, null);
  assert.equal(castShot(oeil(1, 1), EST, [loin], WEAPONS.sniper.range).hit, loin);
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

test('dans l’immeuble, le plafond arrête les balles', () => {
  assert.equal(solid(center(20), 2, center(20)), false);
  assert.equal(solid(center(20), CEILING + 0.1, center(20)), true);
  const { end } = castShot(oeil(20, 20), direction(0, Math.PI / 2 - 0.01), []);
  assert.ok(end.y > CEILING - 0.2 && end.y < CEILING + 0.2);
});

test('dans les étages, on tire par les fenêtres mais pas à travers la façade', () => {
  const tir = (x) => castShot({ x, y: FLOORS[2] + 2, z: BUILDING.z0 + 6 }, direction(0, 0), []).end.z;
  assert.ok(tir(center(23)) < BUILDING.z0);
  assert.ok(tir(center(23) + 1.6) > BUILDING.z0);
});

test('la vitrine du kebab bloque les joueurs mais laisse passer les balles', () => {
  const x = KEBAB.x + 6, z = KEBAB.z + 15.8;
  assert.equal(obstructed(x, z, 1.3, 2), true);
  assert.equal(solid(x, 2, z), false);
  assert.equal(solid(x, 0.5, z), true);
});

// Le tueur est en (5,1) et regarde vers l'ouest, donc vers le lanceur placé en (4,1).
const lance = (hauteur, yaw) => {
  const tueur = { x: center(5), y: 0, z: center(1), yaw };
  const t = createTomato({ x: center(4), y: hauteur, z: center(1) }, EST);
  for (let i = 0; i < 100; i++) {
    const touche = stepTomato(t, 0.05, tueur);
    if (touche) return touche;
  }
  return null;
};

test('une tomate dans les yeux, sur le corps ou dans le dos', () => {
  const face = Math.PI / 2, dos = -Math.PI / 2;
  assert.deepEqual(lance(1.35, face), { body: true, eyes: true });
  assert.deepEqual(lance(0.8, face), { body: true, eyes: false });
  assert.deepEqual(lance(1.35, dos), { body: true, eyes: false });
  assert.deepEqual(lance(2.6, face), { body: false, eyes: false });
});
