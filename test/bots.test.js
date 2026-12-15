import test from 'node:test';
import assert from 'node:assert/strict';
import { clearLine, moveBot } from '../bots.js';
import { GRID, center, isWall, toCell } from '../public/map.js';

test('toutes les lignes de la map ont la même longueur', () => {
  assert.equal(new Set(GRID.map((ligne) => ligne.length)).size, 1);
});

test('un mur bloque la ligne droite', () => {
  assert.equal(clearLine(center(1), center(1), center(5), center(1)), true);
  assert.equal(clearLine(center(1), center(2), center(7), center(2)), false);
});

test('le bot rejoint le joueur sans traverser de mur', () => {
  const bot = { x: center(1), z: center(1), speed: 10, goal: null };
  const joueur = { x: center(22), z: center(22) };
  const distance = () => Math.hypot(bot.x - joueur.x, bot.z - joueur.z);

  for (let i = 0; i < 1000 && distance() > 1.6; i++) {
    moveBot(bot, [joueur], [bot], 0.05);
    assert.equal(isWall(toCell(bot.x), toCell(bot.z)), false);
  }
  assert.ok(distance() <= 1.6);
});
