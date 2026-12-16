// Test volontairement faux, pour vérifier que Render ne déploie pas quand un test échoue. À supprimer ensuite.
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('échec volontaire : Render ne doit pas déployer ce commit', () => {
  assert.equal(1 + 1, 3);
});
