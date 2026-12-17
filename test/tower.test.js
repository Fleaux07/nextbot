import test from 'node:test';
import assert from 'node:assert/strict';
import { moveBot, nodes, replan, setPieces } from '../bots.js';
import { createMissile, stepRocket } from '../combat.js';
import { BUILDING, FLOORS, HELIPAD, PIECES, center, floating, floorAt, isWall, piecesNear, solid, toCell } from '../public/map.js';
import { RAID } from '../public/events.js';

const plan = () => nodes.map((n) => [n.x, n.y, n.z, n.links.map((l) => `${l.x},${l.y},${l.z}`).sort()].join()).sort();
const vole = (r) => { while (!stepRocket(r, 0.05, [])); return r; };
// Mur du rez-de-chaussée côté ouest, avec la rue devant et une pièce derrière.
const rang = Array.from({ length: 8 }, (_, i) => toCell(BUILDING.z0) + i).find((cz) => isWall(toCell(BUILDING.x0), cz) && !isWall(toCell(BUILDING.x0) + 1, cz));
const z = center(rang) + 0.5, x0 = BUILDING.x0;

test('un missile au pied de l’immeuble ouvre la façade, puis tout revient comme avant', () => {
  const avant = plan();
  const r = vole(createMissile(x0 - 0.5, z));
  const trou = piecesNear(r, RAID.breach);
  assert.ok(trou.length > 0 && trou.length < 60, `${trou.length} morceaux`);
  assert.equal(solid(x0 + 1, 1.5, z), true);
  setPieces(trou, true);
  replan();
  assert.equal(solid(x0 + 1, 1.5, z), false);
  assert.ok(nodes.every((n, i) => n.i === i));
  setPieces(trou, false);
  replan();
  assert.equal(solid(x0 + 1, 1.5, z), true);
  assert.deepEqual(plan(), avant);
});

test('un missile perce le toit, le suivant tombe à l’étage du dessous', () => {
  const { x, z: hz, y } = HELIPAD, un = vole(createMissile(x, hz));
  assert.ok(un.y >= y - 0.3);
  const trou = piecesNear(un, RAID.breach);
  setPieces(trou, true);
  assert.equal(floorAt(x, hz, 30), FLOORS.at(-2));
  const deux = vole(createMissile(x, hz));
  assert.ok(deux.y < y - 3);
  setPieces(trou, false);
  assert.equal(floorAt(x, hz, 30), y);
});

test('ce qui ne tient plus au sol tombe, et rien ne flotte dans l’immeuble intact', () => {
  assert.deepEqual(floating(), []);
  const bas = PIECES.flatMap((b, i) => (b.y0 < FLOORS[1] ? [i] : []));
  setPieces(bas, true);
  assert.equal(floating().length, PIECES.length - bas.length);
  setPieces(bas, false);
});

test('un bot passe par le trou et le calcul des chemins reste rapide', () => {
  const trou = piecesNear({ x: x0 + 2, y: 1.5, z: center(rang) }, 2.6);
  setPieces(trou, true);
  const debut = performance.now();
  replan();
  const ms = performance.now() - debut;
  assert.ok(ms < 100, `${ms} ms`);
  const bot = { x: x0 - 6, y: 0, z: center(rang), speed: 8, goal: null }, proie = { x: x0 + 6, y: 0, z: center(rang) };
  for (let i = 0; i < 60; i++) moveBot(bot, [proie], [bot], 0.05);
  assert.ok(Math.hypot(bot.x - proie.x, bot.z - proie.z) < 1.6);
  setPieces(trou, false);
  replan();
});
