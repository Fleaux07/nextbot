import test from 'node:test';
import assert from 'node:assert/strict';
import { closeWall, moveBot, nodes, openWall } from '../bots.js';
import { blastPush, createRocket, direction, stepRocket } from '../combat.js';
import { blocked, launch, slideOff, walk } from '../public/body.js';
import { COLS, KEBAB, SIZE_X, SIZE_Z, WALL_H, broken, cellAt, center, floorAt, isWall, outside, perch, solid, wallsNear } from '../public/map.js';
import { WEAPONS } from '../public/weapons.js';

const FIXE = { vx: 0, vz: 0, jump: 0 };
const joueur = (o) => ({ x: center(1), y: 0, z: center(1), vy: 0, grounded: true, fly: null, ...o });
const tous = [];
for (let z = 0; z < COLS; z++) for (let x = 0; x < COLS; x++) if (cellAt(x, z) === '#') tous.push([x, z]);

test('une roquette explose contre un mur, qui s’ouvre puis se reconstruit', () => {
  const [cx, cz] = tous.find(([x, z]) => x > 2 && z > 1 && z < COLS - 2 && !isWall(x - 1, z) && !isWall(x - 2, z));
  const r = createRocket({ x: center(cx - 1), y: 1.65, z: center(cz) }, direction(-Math.PI / 2, 0));
  for (let i = 0; i < 100 && !stepRocket(r, 0.05, []); i++);
  const murs = wallsNear(r.x, r.z, WEAPONS.rpg.hole), cell = cz * COLS + cx, avant = nodes.length;
  assert.ok(murs.includes(cell));
  assert.equal(solid(center(cx), 1, center(cz)), true);
  openWall(cell);
  assert.equal(solid(center(cx), 1, center(cz)), false);
  assert.equal(nodes.length, avant + 1);
  closeWall(cell);
  assert.equal(solid(center(cx), 1, center(cz)), true);
  assert.equal(nodes.length, avant);
  assert.ok(nodes.every((n, i) => n.i === i && n.links.every((l) => nodes[l.i] === l)));
});

test('le contour de la map est indestructible', () => {
  assert.equal(wallsNear(4.1, 4.1, 3).length, 0);
  assert.equal(wallsNear(SIZE_X - 4.1, SIZE_Z / 2, 1).length, 0);
});

test('le bot va chercher un joueur caché dans un mur détruit', () => {
  for (const [cx, cz] of tous.filter(([x, z]) => !outside(center(x), center(z))).filter((_, i) => i % 25 === 0)) {
    const cell = cz * COLS + cx;
    openWall(cell);
    const bot = { x: center(1), y: 0, z: center(1), speed: 10, goal: null }, proie = { x: center(cx), y: 0, z: center(cz) };
    const ouvert = nodes.at(-1).links.length > 0;
    for (let i = 0; i < 1200 && Math.hypot(bot.x - proie.x, bot.z - proie.z) > 1.6; i++) moveBot(bot, [proie], [bot], 0.05);
    if (ouvert) assert.ok(Math.hypot(bot.x - proie.x, bot.z - proie.z) <= 1.6, `mur ${cx},${cz}`);
    closeWall(cell);
  }
  assert.equal(broken.size, 0);
});

test('tirer à ses pieds propulse plus haut que les murs, avec un léger contrôle', () => {
  const vol = (vx) => {
    const b = joueur();
    launch(b, blastPush({ x: b.x, y: 0.05, z: b.z }, b, WEAPONS.rpg));
    let haut = 0;
    do { walk(b, { vx, vz: 0, jump: 0 }, 0.016); haut = Math.max(haut, b.y); } while (!b.grounded);
    return { haut, loin: b.x - center(1) };
  };
  assert.ok(vol(0).haut > WALL_H + 2 && vol(0).haut < 16);
  assert.ok(Math.abs(vol(0).loin) < 0.1);
  assert.ok(vol(6).loin > 4 && vol(6).loin < 16);
});

test('un joueur posé sur un mur ou un toit interdit glisse jusqu’au sol', () => {
  const lieux = tous.filter(([x, z]) => !outside(center(x), center(z))).map(([x, z]) => ({ x: center(x), y: WALL_H, z: center(z) }));
  for (let x = 1; x < 24; x += 3) for (let z = 1; z < 16; z += 3) lieux.push({ x: KEBAB.x + x, y: floorAt(KEBAB.x + x, KEBAB.z + z, 9), z: KEBAB.z + z });
  for (const lieu of lieux) {
    const b = joueur(lieu);
    for (let i = 0; i < 400 && (!b.grounded || slideOff(b)); i++) walk(b, FIXE, 0.016);
    assert.ok(b.grounded && b.y < 2 && !perch(b.x, b.y, b.z), `${JSON.stringify(lieu)} -> ${b.x},${b.y},${b.z}`);
    assert.equal(blocked(b.x, b.y, b.z, 0.1), false);
  }
});
