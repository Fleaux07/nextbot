import test from 'node:test';
import assert from 'node:assert/strict';
import { clearLine, dropSpot, moveBot, nearSpawn, nodes } from '../bots.js';
import { FLOORS, GRID, HELIPAD, KEBAB, center as caseCentre, floorAt, isWall, obstructed, toCell } from '../public/map.js';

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

test('l’amongus apparaît près de sa cible, au même étage si possible, et la rattrape', () => {
  for (const cible of [sol(1, 1), sol(40, 40), { x: HELIPAD.x, y: HELIPAD.y, z: HELIPAD.z }]) for (let i = 0; i < 10; i++) {
    const bot = { ...nearSpawn(cible), speed: 10.5, goal: null }, d = () => Math.hypot(bot.x - cible.x, bot.z - cible.z);
    assert.ok(d() >= 12 && d() <= 20);
    assert.ok(Math.abs(bot.y - cible.y) < 2);
    for (let j = 0; j < 400 && d() > 1.6; j++) moveBot(bot, [cible], [bot], 0.05);
    assert.ok(d() <= 1.6);
  }
});

test('le sniper est toujours largué sur une case à ciel ouvert', () => {
  for (let i = 0; i < 300; i++) {
    const { x, z } = dropSpot();
    assert.equal(obstructed(x, z, 0, 60), false);
  }
});

test('deux bots qui se chevauchent : l’un grimpe sur l’autre, bondit et attrape un joueur perché', () => {
  // Joueur debout sur un mur de 6 mètres, hors de portée d'un bot seul.
  const proie = { x: caseCentre(6), y: 6, z: caseCentre(2) };
  assert.equal(floorAt(proie.x, proie.z, 9), 6);
  const bots = [0, 1].map((i) => ({ x: caseCentre(6) + i, y: 0, z: caseCentre(1), speed: 9, goal: null }));
  let haut = 0, pris = false;
  for (let i = 0; i < 200 && !pris; i++) for (const b of bots) {
    moveBot(b, [proie], bots, 0.05);
    haut = Math.max(haut, b.y);
    pris ||= Math.hypot(b.x - proie.x, b.z - proie.z) < 1.6 && Math.abs(b.y - proie.y) < 1;
  }
  assert.ok(haut > 6);
  assert.ok(pris);
});

test('les bots qui se font la courte échelle ne finissent jamais dans un mur', () => {
  const bots = Array.from({ length: 5 }, () => ({ ...sol(1, 1), speed: 11, goal: null }));
  let sauts = 0;
  for (let i = 0; i < 4000; i++) {
    const proie = [sol(40, 40), sol(1, 20), sol(27, 27), sol(40, 8)][Math.floor(i / 1000)];
    for (const b of bots) {
      const avant = b.hop;
      moveBot(b, [proie], bots, 0.05);
      if (b.hop && !avant) sauts++;
      assert.equal(obstructed(b.x, b.z, b.y + 1.5, b.y + 2.9) && !b.hop, false);
      assert.ok(Number.isFinite(b.x + b.y + b.z) && b.y >= 0 && b.y < 40);
    }
  }
  assert.ok(sauts > 5);
  assert.ok(bots.some((b) => Math.hypot(b.x - sol(40, 8).x, b.z - sol(40, 8).z) < 4));
});

test('deux bots réunis bondissent tous les deux sur un hélico proche, quelle que soit sa hauteur', () => {
  const essai = (pilote, vitesse = 0) => {
    const bots = [0, 1].map((i) => ({ x: caseCentre(8) + i, y: 0, z: caseCentre(8), speed: 9, goal: null })), pris = new Set();
    for (let i = 0; i < 100; i++) {
      pilote.x += vitesse * 0.05;
      for (const b of bots) {
        moveBot(b, [pilote], bots, 0.05);
        if (Math.hypot(b.x - pilote.x, b.z - pilote.z) < 2.6 && Math.abs(b.y - pilote.y) < 3) pris.add(b);
      }
    }
    return { pris: pris.size, bots };
  };
  const pilote = (x, y) => ({ x: caseCentre(8) + x, y, z: caseCentre(8), alive: true, flying: true });
  for (const y of [8, 20, 38]) assert.equal(essai(pilote(6, y)).pris, 2);
  assert.ok(essai(pilote(-2, 38), 10).pris > 0); // même s'il avance
  assert.equal(essai({ ...pilote(6, 20), flying: false }).pris, 0); // un joueur à pied en l'air n'est pas visé
});
