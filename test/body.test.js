import test from 'node:test';
import assert from 'node:assert/strict';
import { THROW, blocked, stepThrown, throwBody } from '../public/body.js';
import { nodes } from '../bots.js';
import { floorAt } from '../public/map.js';

test('un joueur projeté s’envole puis retombe au sol', () => {
  const b = throwBody(nodes[0], 1, 0);
  let haut = 0, temps = 0;
  while (!stepThrown(b, 0.02)) { haut = Math.max(haut, b.y); temps += 0.02; }
  assert.ok(haut > 2);
  assert.ok(Math.hypot(b.x - nodes[0].x, b.z - nodes[0].z) > 6);
  assert.ok(temps > 1 && temps < THROW.max);
});

test('un joueur projeté ne finit jamais coincé dans le décor', () => {
  for (let i = 0; i < nodes.length; i += 5) {
    const n = nodes[i], a = i * 1.7, b = throwBody(n, Math.cos(a), Math.sin(a));
    if (blocked(b.x, b.y, b.z, 0.15)) continue;
    while (!stepThrown(b, 0.03)) assert.equal(blocked(b.x, b.y, b.z, 0.15), false);
    assert.ok(b.y - floorAt(b.x, b.z, b.y + 0.2) < 1.5, `en l’air en ${b.x},${b.y},${b.z}`);
  }
});
