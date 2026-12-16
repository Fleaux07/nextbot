import test from 'node:test';
import assert from 'node:assert/strict';
import { clearLine, moveBot, nodes } from '../bots.js';
import { FLOORS, GRID, HELIPAD, KEBAB, center as caseCentre, floorAt, isWall, toCell } from '../public/map.js';

// Les cases sont comptées depuis l'ancien coin de la map, agrandie de 7 cases de chaque côté.
const center = (c) => caseCentre(c + 7);

const sol = (cx, cz) => ({ x: center(cx), y: 0, z: center(cz) });

test('toutes les lignes de la map ont la même longueur', () => {
  assert.equal(new Set(GRID.map((ligne) => ligne.length)).size, 1);
});

test('un mur bloque la ligne droite', () => {
  assert.equal(clearLine(sol(1, 1), sol(5, 1)), true);
  assert.equal(clearLine(sol(1, 2), sol(7, 2)), false);
});

test('le bot rejoint le joueur sans traverser de mur', () => {
  const bot = { ...sol(1, 1), speed: 10, goal: null };
  const joueur = sol(28, 28);
  const distance = () => Math.hypot(bot.x - joueur.x, bot.z - joueur.z);

  for (let i = 0; i < 1000 && distance() > 1.6; i++) {
    moveBot(bot, [joueur], [bot], 0.05);
    assert.equal(isWall(toCell(bot.x), toCell(bot.z)), false);
  }
  assert.ok(distance() <= 1.6);
});

test('toutes les cases libres de la map sont reliées', () => {
  const vues = new Set(nodes.filter((n) => n.y < 5).map((n) => `${toCell(n.x)},${toCell(n.z)}`));
  const libres = GRID.flatMap((ligne, z) => [...ligne].filter((_, x) => !isWall(x, z))).length;
  assert.equal(vues.size, libres);
});

test('chaque étage et le toit sont accessibles', () => {
  for (const y of FLOORS) assert.ok(nodes.filter((n) => Math.abs(n.y - y) < 0.4).length > 40, `étage à ${y}`);
});

test('le bot monte sur l’héliport, puis redescend, sans sauter dans le vide', () => {
  const bot = { ...sol(1, 1), speed: 10, goal: null };
  for (const joueur of [{ x: HELIPAD.x, y: HELIPAD.y, z: HELIPAD.z }, sol(40, 40)]) {
    const distance = () => Math.hypot(bot.x - joueur.x, 3 * (bot.y - joueur.y), bot.z - joueur.z);
    for (let i = 0; i < 2000 && distance() > 1.6; i++) {
      const avant = bot.y;
      moveBot(bot, [joueur], [bot], 0.05);
      assert.ok(Math.abs(bot.y - avant) < 1.5);
      assert.equal(bot.y, floorAt(bot.x, bot.z, bot.y + 0.01));
    }
    assert.ok(distance() <= 1.6);
  }
});

test('le bot entre dans le kebab et fait le tour du comptoir', () => {
  const bot = { ...sol(1, 40), speed: 10, goal: null };
  for (const [x, z] of [[18, 10], [8, 4]]) { // en salle, puis en cuisine
    const joueur = { x: KEBAB.x + x, y: 0, z: KEBAB.z + z };
    const distance = () => Math.hypot(bot.x - joueur.x, bot.z - joueur.z);
    for (let i = 0; i < 1000 && distance() > 1.6; i++) {
      moveBot(bot, [joueur], [bot], 0.05);
      assert.ok(bot.y < 1.5);
    }
    assert.ok(distance() <= 1.6);
  }
});

test('le bot entre dans l’immeuble pour attraper un joueur', () => {
  const bot = { ...sol(1, 40), speed: 10, goal: null };
  const joueur = sol(24, 18);
  const distance = () => Math.hypot(bot.x - joueur.x, bot.z - joueur.z);
  for (let i = 0; i < 1000 && distance() > 1.6; i++) moveBot(bot, [joueur], [bot], 0.05);
  assert.ok(distance() <= 1.6);
});
