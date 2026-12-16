import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closeWall, moveBot, nodes, raiseBuildings, razeMap } from '../bots.js';
import { blocked } from '../public/body.js';
import { BREAKABLE, BUILDING, KEBAB, broken, center, evict, floorAt, isWall, obstructed, outside, razed } from '../public/map.js';

const plan = () => nodes.map((n) => [n.x, n.y, n.z, n.links.map((l) => `${l.x},${l.y},${l.z}`).sort()].join()).sort();
const reconstruire = () => { raiseBuildings(); BREAKABLE.forEach(closeWall); };
const milieu = { x: (BUILDING.x0 + BUILDING.x1) / 2, z: (BUILDING.z0 + BUILDING.z1) / 2 };

test('la nuke rase toute la map, sauf le contour, puis tout revient comme avant', () => {
  const avant = plan();
  razeMap();
  for (let cx = 1; cx < 55; cx++) for (let cz = 1; cz < 55; cz++) {
    assert.equal(isWall(cx, cz), false);
    assert.equal(obstructed(center(cx), center(cz), 1.3, 60), false); // rien de plus haut que des gravats
  }
  assert.ok(isWall(0, 5) && outside(1, 1));
  reconstruire();
  assert.equal(razed, false);
  assert.equal(broken.size, 0);
  assert.deepEqual(plan(), avant);
});

test('un bot traverse les ruines de l’immeuble', () => {
  razeMap();
  const proie = { x: BUILDING.x1 + 6, y: 0, z: milieu.z }, bot = { x: BUILDING.x0 - 6, y: 0, z: milieu.z, speed: 10, goal: null };
  for (let i = 0; i < 200; i++) moveBot(bot, [proie], [bot], 0.05);
  assert.ok(Math.hypot(bot.x - proie.x, bot.z - proie.z) < 1.6);
  reconstruire();
});

test('personne ne reste sous un bâtiment qui se relève', () => {
  for (const [x0, z0, w, d] of [[BUILDING.x0, BUILDING.z0, 40, 32], [KEBAB.x, KEBAB.z, 24, 20]])
    for (let x = 0.5; x < w; x += 2) for (let z = 0.5; z < d; z += 2) {
      const p = { x: x0 + x, y: 0, z: z0 + z };
      evict(p);
      assert.equal(blocked(p.x, p.y, p.z, 0.1), false);
      assert.equal(floorAt(p.x, p.z, 2), 0);
    }
  const pilote = { ...milieu, y: 35 }; // en vol au-dessus : il n'est pas déplacé
  assert.equal(evict(pilote), false);
});
