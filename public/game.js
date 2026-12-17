import * as THREE from 'three';
import {
  BOXES, BUILDING, BUILDING_H, CELL, COLS, CRATE_H, FLOORS, GRID, HELIPAD, PIECES, RAMPS, ROWS, SIZE_X, SIZE_Z, WALL_H,
  center, evict, razed, solid, toCell,
} from './map.js';
import { BOT_HP, EYE, ORDER, PLAYER_HP, WEAPONS } from './weapons.js';
import { launch, stepThrown, throwBody, unstick, walk } from './body.js';
import { makeRagdoll } from './ragdoll.js';
import { HELI, HOME, heliFloor, stepHeli } from './heli.js';
import { CAR, VENDOR, nudge, stepCar } from './car.js';
import { BOOTS } from './shop.js';
import { createShop } from './boutique.js';
import { PLANE, RAID } from './events.js';
import { createSky } from './raid.js';
import { createDestruction, makeBomb } from './destruction.js';
import { createVendor, hunterPortrait, makeBoots, makeCar, makeDrop, makeHunter, makePlane } from './models.js';
import { makeHelicopter } from './helicopter.js';
import { canvasTexture, hideBox, mergeBoxes, speckle } from './draw.js';
import { makeTomato } from './tomato.js';
import { buildKebab } from './kebab.js';
import { createEffects, createPickups, createSounds, makeBar, makeRocket, makeStain, makeWeapon } from './arsenal.js';

const $ = (id) => document.getElementById(id);
const WALK = 6.5, SPRINT = 11.5, JUMP = 9;

// ---------- Scène ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb0bd);
scene.fog = new THREE.Fog(0x9fb0bd, 30, 135);
const camera = new THREE.PerspectiveCamera(78, 1, 0.1, 200);
camera.rotation.order = 'YXZ';

scene.add(new THREE.HemisphereLight(0xdfeaf2, 0x5d6650, 1.7));
const sun = new THREE.DirectionalLight(0xfff0d0, 2.2);
sun.position.set(SIZE_X / 2 + 77, 120, SIZE_Z / 2 + 43);
sun.target.position.set(SIZE_X / 2, 0, SIZE_Z / 2);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -160, right: 160, top: 160, bottom: -160, far: 330 });
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);

const groundTex = canvasTexture(256, (g, s) => {
  speckle(g, s, '#6f7a52', 2500, .12);
  g.strokeStyle = 'rgba(0,0,0,.13)'; g.lineWidth = 2; g.strokeRect(0, 0, s, s);
}, COLS, ROWS);
const wallTex = canvasTexture(256, (g, s) => {
  speckle(g, s, '#b9b3a6', 1500, .1);
  g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 3;
  for (let y = 0; y < 4; y++) {
    g.strokeRect(-4, y * 64, s + 8, 64);
    for (let x = 0; x < 3; x++) {
      const px = x * 128 + (y % 2) * 64;
      g.beginPath(); g.moveTo(px, y * 64); g.lineTo(px, y * 64 + 64); g.stroke();
    }
  }
});
const crateTex = canvasTexture(128, (g, s) => {
  speckle(g, s, '#b5732f', 500, .12);
  g.strokeStyle = '#6b3f14'; g.lineWidth = 12; g.strokeRect(6, 6, s - 12, s - 12);
  g.beginPath(); g.moveTo(6, 6); g.lineTo(s - 6, s - 6); g.stroke();
});

const ground = new THREE.Mesh(new THREE.PlaneGeometry(SIZE_X, SIZE_Z), new THREE.MeshLambertMaterial({ map: groundTex }));
ground.rotation.x = -Math.PI / 2;
ground.position.set(SIZE_X / 2, 0, SIZE_Z / 2);
ground.receiveShadow = true;
scene.add(ground);

function addBoxes(char, height, map) {
  const cells = [];
  GRID.forEach((row, z) => [...row].forEach((c, x) => c === char && cells.push([x, z])));
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, height, CELL), new THREE.MeshLambertMaterial({ map }), cells.length);
  const m = new THREE.Matrix4();
  cells.forEach(([x, z], i) => mesh.setMatrixAt(i, m.makeTranslation(center(x), height / 2, center(z))));
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  return { mesh, index: new Map(cells.map(([x, z], i) => [z * COLS + x, i])) };
}
const walls = addBoxes('#', WALL_H, wallTex);
const crates = addBoxes('c', CRATE_H, crateTex);

// ---------- Immeuble ----------
const padLights = [];
const pieceViews = []; // numéro de morceau -> { mesh, i } : où il est dessiné
const fixtures = []; // { object, piece } : lampes et objets posés sur un morceau, qui disparaissent avec lui
let hidePadTile = null;
const fix = (object, x, y, z) => {
  const piece = PIECES.findIndex((b) => x >= b.x0 && x < b.x1 && z >= b.z0 && z < b.z1 && y >= b.y0 && y < b.y1);
  if (piece >= 0) fixtures.push({ object, piece });
};
const tower = new THREE.Group(), shopGroup = new THREE.Group(); // l'immeuble et le kebab s'effondrent d'un bloc
scene.add(tower, shopGroup);
{
  const lambert = (o) => new THREE.MeshLambertMaterial(o);
  const brick = canvasTexture(256, (g, s) => {
    speckle(g, s, '#9c5f49', 1500, .09);
    g.strokeStyle = 'rgba(225,205,180,.3)'; g.lineWidth = 2;
    for (let y = 0; y < 8; y++) {
      g.strokeRect(-4, y * 32, s + 8, 32);
      for (let x = 0; x < 4; x++) {
        const px = x * 64 + (y % 2) * 32;
        g.beginPath(); g.moveTo(px, y * 32); g.lineTo(px, y * 32 + 32); g.stroke();
      }
    }
  }, .5, .5);
  const tiles = canvasTexture(128, (g, s) => {
    speckle(g, s, '#8f8a80', 300, .08);
    g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, 0, s / 2, s / 2); g.fillRect(s / 2, s / 2, s / 2, s / 2);
  }, .25, .25);
  const plaster = lambert({ color: 0xc2b59f, emissive: 0x2a2620 });
  const cream = lambert({ color: 0xcfc4b0 });
  const ceiling = lambert({ color: 0xd8d2c6, emissive: 0x5a554a });
  const all = (m) => [m, m, m];

  // Matériaux par type de boîte : [côtés, dessus, dessous]
  const looks = {
    plaster: all(plaster),
    slab: [cream, lambert({ map: tiles }), ceiling],
    brick: all(lambert({ map: brick, emissive: 0x1c1310 })),
    rail: all(lambert({ color: 0x3d4650 })),
    shed: all(lambert({ color: 0x8d5643 })),
    edge: all(lambert({ color: 0x6b6a67 })),
    vent: all(lambert({ color: 0xa9adb0 })),
    pad: all(lambert({ color: 0x54585c })),
    step: [lambert({ color: 0x8b857b }), lambert({ color: 0xb3ada1 }), cream],
  };

  for (const kind of Object.keys(looks).filter((k) => k !== 'step')) {
    const ids = PIECES.flatMap((b, i) => (b.kind === kind ? [i] : []));
    const mesh = mergeBoxes(tower, ids.map((i) => PIECES[i]), looks[kind]);
    ids.forEach((id, i) => { pieceViews[id] = { mesh, i }; });
  }

  // Marches : on glisse sur une pente, mais on voit un escalier.
  const STEPS = 16;
  mergeBoxes(tower, RAMPS.flatMap((r) => Array.from({ length: STEPS }, (_, i) => {
    const w = (r.x1 - r.x0) / STEPS, n = r.dir > 0 ? i : STEPS - 1 - i;
    return { x0: r.x0 + n * w, x1: r.x0 + (n + 1) * w, y0: r.y0, y1: r.y0 + ((r.y1 - r.y0) * (i + .5)) / STEPS, z0: r.z0, z1: r.z1 };
  })), looks.step);

  // Sol du rez-de-chaussée
  const { x0, x1, z0, z1 } = BUILDING, w = x1 - x0, d = z1 - z0, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  const floorTex = tiles.clone();
  floorTex.repeat.set(w / CELL, d / CELL);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lambert({ map: floorTex }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(mx, .02, mz);
  floor.receiveShadow = true;
  tower.add(floor);

  // Plafonniers à chaque étage ; seules les lampes du bas éclairent vraiment (les étages ont des fenêtres).
  const lampGeo = new THREE.BoxGeometry(2, .08, .6), lampMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });
  for (let k = 1; k < FLOORS.length; k++) for (const [lx, lz] of [[-1, 1], [1, -1], [1, 1], [-1.6, -1]]) { // la dernière est décalée pour éviter l'escalier
    const x = mx + lx * w / 4, z = mz + lz * d / 4, y = FLOORS[k] - .34;
    if (k === 1) {
      const light = new THREE.PointLight(0xffe2b0, 30, 16);
      light.position.set(x, y - 1, z);
      tower.add(light);
    }
    if (solid(x, y + .1, z)) {
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(x, y, z);
      tower.add(lamp);
      fix(lamp, x, y + .1, z);
    }
  }

  // Héliport : marquage, balises et manche à air
  const marks = canvasTexture(1024, (g, s) => {
    speckle(g, s, '#54585c', 5000, .1);
    g.strokeStyle = '#f2f2ee'; g.lineWidth = 14; g.strokeRect(30, 30, s - 60, s - 60);
    g.strokeStyle = '#f5c518'; g.lineWidth = 34;
    g.beginPath(); g.arc(s / 2, s / 2, 370, 0, 7); g.stroke();
    g.fillStyle = '#f2f2ee';
    g.fillRect(340, 310, 80, 404); g.fillRect(604, 310, 80, 404); g.fillRect(400, 472, 224, 80);
  });
  const { x: px, z: pz, size, y: py } = HELIPAD;
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(size, size, size / 2, size / 2), lambert({ map: marks }));
  deck.rotation.x = -Math.PI / 2;
  deck.position.set(px, py + .02, pz);
  deck.receiveShadow = true;
  tower.add(deck);
  // Le marquage est découpé comme les morceaux du dessous, par carrés de 2 m.
  const quads = deck.geometry.index, full = quads.array.slice();
  hidePadTile = (b, hidden) => {
    const at = (Math.round((b.z0 - pz + size / 2) / 2) * (size / 2) + Math.round((b.x0 - px + size / 2) / 2)) * 6;
    for (let i = at; i < at + 6; i++) quads.array[i] = hidden ? 0 : full[i];
    quads.needsUpdate = true;
  };
  const bulb = new THREE.SphereGeometry(.14, 12, 8);
  for (let i = 0; i < 16; i++) {
    const side = Math.floor(i / 4), t = (i % 4) / 4 * size - size / 2, e = size / 2 - .25;
    const [lx, lz] = [[t, -e], [e, t], [-t, e], [-e, -t]][side];
    const light = new THREE.Mesh(bulb, new THREE.MeshBasicMaterial());
    light.position.set(px + Math.max(-e, Math.min(e, lx)), py + .08, pz + Math.max(-e, Math.min(e, lz)));
    tower.add(light);
    fix(light, light.position.x, py - .1, light.position.z);
    padLights.push(light.material);
  }
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 4, 8), lambert({ color: 0xe8e8e8 }));
  pole.position.set(x1 - .25, BUILDING_H + 3, z0 + .25);
  tower.add(pole);
  fix(pole, x1 - .25, BUILDING_H + .5, z0 + .25);
  for (let i = 0; i < 5; i++) {
    const r = .42 - i * .05;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(r - .05, r, .5, 14, 1, true),
      lambert({ color: i % 2 ? 0xffffff : 0xff5a1f, side: THREE.DoubleSide }));
    ring.rotation.z = Math.PI / 2 + .15;
    ring.position.set(x1 - .6 - i * .49, BUILDING_H + 4.8 - i * .075, z0 + .25);
    tower.add(ring);
    fix(ring, x1 - .25, BUILDING_H + .5, z0 + .25);
  }
}
const kebab = buildKebab(shopGroup), vendor = createVendor(scene);
sun.shadow.autoUpdate = false; // la map ne bouge pas
sun.shadow.needsUpdate = true;

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- Nextbots ----------
const listener = new THREE.AudioListener();
camera.add(listener);
scene.add(camera);
const bots = new Map(); // id -> { def, sprite, audio, buffer, tx, tz }
const effects = createEffects(scene);
const pickups = createPickups(scene);
const sounds = createSounds(listener, scene);
const destruction = createDestruction({
  scene, camera, sun, ground, tower, shop: shopGroup, walls, crates, effects,
  onStrike() {
    if (!joined) return;
    sounds.here('boom');
    setTimeout(() => sounds.here('boom'), 900);
    $('flash').animate([{ opacity: 1 }, { opacity: 1, offset: 0.12 }, { opacity: 0 }], 1800);
  },
});
function syncWalls(m) {
  const event = destruction.sync(m.broken, m.razed);
  if (event === 'raised') {
    if (joined) addFeed('La map se reconstruit');
    evict(flying ?? driving ?? me); // personne sous l'immeuble qui ressort de terre
  }
  if (me.alive && !flying && !driving) unstick(me);
}

// Trous dans l'immeuble : gone est la liste complète des morceaux manquants.
const RUBBLE = { brick: 0x9c5f49, plaster: 0xc2b59f, slab: 0x8f8a80, shed: 0x8d5643, rail: 0x3d4650, edge: 0x6b6a67, vent: 0xa9adb0, pad: 0x54585c };
function syncPieces({ gone }) {
  const now = new Set(gone), changed = PIECES.flatMap((b, i) => (b.gone !== now.has(i) ? [i] : []));
  const fell = changed.filter((i) => now.has(i));
  for (const i of changed) {
    const b = PIECES[i], { mesh, i: n } = pieceViews[i];
    b.gone = now.has(i);
    hideBox(mesh, n, b.gone);
    if (b.kind === 'pad') hidePadTile(b, b.gone);
  }
  if (!changed.length) return;
  for (const f of fixtures) f.object.visible = !PIECES[f.piece].gone;
  sun.shadow.needsUpdate = true;
  if (!joined) return;
  if (fell.length < 150) for (const i of fell) effects.crumble(PIECES[i], RUBBLE[PIECES[i].kind], Math.max(1, Math.min(5, Math.round(60 / fell.length))));
  if (me.alive && !flying && !driving) unstick(me);
}

// ---------- Hélicoptère ----------
const heli = { ...makeHelicopter(), to: { ...HOME, pitch: 0, roll: 0 }, fresh: true, hp: HELI.hp, pilot: 0, bar: makeBar(2.6) };
heli.audio = sounds.loop('rotor', heli.group);
heli.bar.group.position.y = 3.9;
heli.group.add(heli.bar.group);
heli.group.visible = false;
scene.add(heli.group, heli.shadow);
let flying = null; // quand on pilote : { x, y, z, vx, vy, vz, yaw, pitch, roll }
let nextGun = 0;

const nearHeli = () => heli.hp > 0 && !heli.pilot
  && Math.hypot(me.x - heli.to.x, me.z - heli.to.z) < HELI.reach && Math.abs(me.y - heli.to.y) < 2;

function updateHeli(now, dt, k) {
  const alive = heli.hp > 0, at = flying ?? heli.to, p = heli.group.position;
  heli.group.visible = heli.shadow.visible = alive;
  if (flying || heli.fresh) { p.set(at.x, at.y, at.z); heli.body.rotation.set(at.pitch, at.yaw, at.roll); heli.fresh = false; }
  else {
    p.lerp(at, k);
    const r = heli.body.rotation;
    r.x += (at.pitch - r.x) * k; r.z += (at.roll - r.z) * k;
    r.y += Math.atan2(Math.sin(at.yaw - r.y), Math.cos(at.yaw - r.y)) * k;
  }
  // Le rotor se lance et s'arrête progressivement.
  heli.spin += ((alive && heli.pilot ? 1 : 0) - heli.spin) * (1 - Math.exp(-1.5 * dt));
  if (!alive) heli.spin = 0;
  heli.rotor.rotation.y += heli.spin * 26 * dt;
  if (now - (heli.shotAt ?? -1e9) < 150) heli.barrels.rotation.z += 30 * dt;
  heli.audio.setVolume(joined ? heli.spin * 0.8 : 0);
  heli.audio.setPlaybackRate(0.6 + heli.spin * 0.4);
  heli.bar.group.visible = !flying && heli.hp < HELI.hp;
  heli.shadow.position.set(p.x, heliFloor(p.x, p.z, p.y + 0.1) + 0.05, p.z);

  // Même barre pour les deux véhicules.
  const [label, hp, max] = driving ? ['Banana car', cars.get(driving.id)?.hp ?? CAR.hp, CAR.hp] : ['Hélico', heli.hp, HELI.hp];
  $('heliHp').hidden = !(flying || driving);
  $('stamina').hidden = !!(flying || driving);
  $('heliHp').firstElementChild.style.transform = `scaleX(${hp / max})`;
  $('heliHp').lastElementChild.textContent = `${label} ${hp}`;
  $('heliHp').classList.toggle('low', hp <= max * 0.3);
}

function flyHeli(dt) {
  const on = (...c) => c.some((key) => keys.has(key));
  stepHeli(flying, {
    f: on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'),
    s: on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'),
    u: on('Space') - on('ShiftLeft', 'ShiftRight'),
    yaw: me.yaw,
  }, dt);
  Object.assign(me, { x: flying.x, y: flying.y, z: flying.z });
}

// Caméra derrière et au-dessus du véhicule, dans l'axe du regard.
function chaseCamera(at, height, far) {
  const dx = Math.sin(me.yaw) * Math.cos(me.pitch), dy = -Math.sin(me.pitch), dz = Math.cos(me.yaw) * Math.cos(me.pitch);
  const y = at.y + height;
  let d = 0;
  while (d < far && y + dy * (d + 0.5) > 0.5 && !solid(at.x + dx * (d + 0.5), y + dy * (d + 0.5), at.z + dz * (d + 0.5))) d += 0.25;
  camera.position.set(at.x + dx * d, y + dy * d, at.z + dz * d);
  camera.rotation.set(me.pitch, me.yaw, 0);
}

function fireGun(now) {
  if (!firing || menuOpen || now < nextGun) return;
  nextGun = now + HELI.gun.cooldown;
  sendFly();
  const { x, y, z } = camera.position;
  send({ type: 'gun', x, y, z, yaw: me.yaw, pitch: me.pitch, t: serverTime - 70 });
  sounds.here('gun');
}
const sendFly = () => send({ type: 'fly', x: flying.x, y: flying.y, z: flying.z, yaw: flying.yaw, pitch: flying.pitch, roll: flying.roll });

// ---------- Banana car ----------
const cars = new Map(); // id -> { model, driver, body, to, audio }
let driving = null; // quand on conduit : { id, x, y, z, yaw, v, vy, steer }
let talking = false; // dialogue ouvert avec le patron
let purse = { coins: 0, boots: false };
function showPurse() {
  $('coins').textContent = purse.coins;
  $('boots').hidden = !purse.boots;
}
showPurse();

// Boutique : elle libère la souris, sans mettre la partie en pause.
let shopping = false;
const shop = createShop({ buy: (type) => send({ type }), leave: () => closeShop() });
const stock = () => ({ ...purse, nuke: !!nuke, razed });
function openShop() {
  talking = false;
  shopping = true;
  firing = aiming = false;
  keys.clear();
  if (document.pointerLockElement) document.exitPointerLock();
  shop.open(stock());
}
function closeShop() {
  if (!shopping) return;
  shopping = false;
  shop.close();
  document.activeElement?.blur();
  if (!menuOpen) lockPointer(); // si le navigateur refuse, un clic dans le jeu suffit
}

// ---------- Tir depuis les airs ----------
let raid = null; // pendant le vol : { left, until }, la souris est libre
const sky = createSky({ scene, camera });
const missile = makeBomb();
missile.scale.setScalar(0.35);
function startRaid(m) {
  const now = performance.now();
  raid = { left: m.left, until: now + m.ms };
  talking = firing = aiming = false;
  closeShop();
  keys.clear();
  equip(null);
  if (document.pointerLockElement) document.exitPointerLock();
  sky.start(now, me);
  destruction.outskirts(true);
  document.body.classList.add('raiding');
  $('raid').hidden = false;
  showMissiles();
}
function stopRaid() {
  if (!raid) return;
  raid = null;
  sky.stop();
  destruction.outskirts(false);
  document.body.classList.remove('raiding');
  $('raid').hidden = true;
  if (!menuOpen && !chatting && !consoleOpen) lockPointer();
}
function showMissiles() {
  $('missiles').replaceChildren(...Array.from({ length: RAID.missiles }, (_, i) => {
    const el = document.createElement('i');
    el.classList.toggle('used', i >= raid.left);
    return el;
  }));
  $('missiles').setAttribute('aria-label', `Missiles restants : ${raid.left}`);
}
function updateRaid(now) {
  const list = [...others].filter(([, o]) => o.alive && o.alive !== 4);
  sky.update(now, list.map(([id, o]) => ({ id, name: names.get(id) ?? 'Joueur', color: playerColor(id).getStyle(), at: o.group.position })), raid.left > 0);
  const left = Math.max(0, Math.ceil((raid.until - now) / 1000));
  const text = raid.left && left ? `Clique sur la map pour bombarder, ${left} s` : 'Retour au sol…';
  if ($('raidText').textContent !== text) $('raidText').textContent = text;
}

function syncCars(list) {
  const ids = new Set(list.map((c) => c[0]));
  for (const [id, c] of cars) if (!ids.has(id)) {
    if (c.audio.isPlaying) c.audio.stop();
    scene.remove(c.model.group);
    c.body?.userData.dispose();
    c.bar.dispose();
    cars.delete(id);
  }
  for (const [id, x, y, z, yaw, v, steer, driver, hp] of list) {
    let c = cars.get(id);
    if (!c) {
      const model = makeCar();
      model.group.position.set(x, y, z);
      model.group.rotation.y = yaw;
      scene.add(model.group);
      const bar = makeBar(1.8);
      bar.group.position.y = 3.3;
      model.group.add(bar.group);
      c = { model, bar, driver: 0, body: null, audio: sounds.loop('motor', model.group) };
      cars.set(id, c);
    }
    c.to = { id, x, y, z, yaw, v, steer };
    c.hp = hp;
    c.bar.set(hp / CAR.hp);
    c.bar.group.visible = hp < CAR.hp && driving?.id !== id;
    if (driver === c.driver) continue;
    // Le conducteur est dessiné dans la voiture, pour que chacun se voie aussi au volant.
    c.driver = driver;
    c.body?.userData.dispose();
    c.body = driver ? playerBody(driver) : null;
    if (c.body) { c.body.position.y = 0.55; c.model.group.add(c.body); }
  }
}

function updateCars(dt, k) {
  for (const [id, c] of cars) {
    const mine = driving?.id === id, at = mine ? driving : c.to, g = c.model.group;
    if (mine) { g.position.set(at.x, at.y, at.z); g.rotation.y = at.yaw; }
    else {
      g.position.lerp(at, k);
      g.rotation.y += Math.atan2(Math.sin(at.yaw - g.rotation.y), Math.cos(at.yaw - g.rotation.y)) * k;
    }
    c.model.animate(at.v, at.steer, dt);
    c.audio.setVolume(joined && c.driver ? 0.35 : 0);
    c.audio.setPlaybackRate(0.8 + Math.abs(at.v) / 12);
  }
}

const bumps = new Map(); // voiture percutée -> élan à lui transmettre, envoyé avec la position
function driveCar(dt) {
  const on = (...c) => c.some((key) => keys.has(key)), yaw = driving.yaw;
  const hits = stepCar(driving, {
    f: on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'),
    s: on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'),
    brake: on('Space'),
  }, dt, [...cars.values()].map((c) => c.to).filter((c) => c.id !== driving.id));
  for (const { car, px, pz } of hits) {
    const b = bumps.get(car.id) ?? { px: 0, pz: 0 };
    bumps.set(car.id, { px: b.px + px, pz: b.pz + pz });
  }
  me.yaw += driving.yaw - yaw; // la caméra tourne avec la voiture, la souris sert à regarder autour
  Object.assign(me, { x: driving.x, y: driving.y, z: driving.z });
}
function sendDrive() {
  send({ type: 'steer', x: driving.x, y: driving.y, z: driving.z, yaw: driving.yaw, v: driving.v, steer: driving.steer });
  for (const [id, b] of bumps) send({ type: 'bump', id, ...b });
  bumps.clear();
}

const nearVendor = () => Math.hypot(me.x - VENDOR.x, me.z - VENDOR.z) < VENDOR.reach && Math.abs(me.y - VENDOR.y) < 1.5;
function nearCar() {
  for (const [id, c] of cars)
    if (!c.driver && Math.hypot(me.x - c.to.x, me.z - c.to.z) < CAR.reach && Math.abs(me.y - c.to.y) < 1.5) return id;
  return null;
}

// Touche E : sortir du véhicule, sinon ce qu'il y a de plus proche.
function interact() {
  if (raid || flattened()) return;
  if (flying) send({ type: 'board' });
  else if (driving) send({ type: 'car' });
  else if (nearVendor()) talking = !talking;
  else if (nearHeli()) send({ type: 'board' });
  else if (nearCar()) send({ type: 'car', id: nearCar() });
}
function updatePrompt() {
  const free = joined && me.alive && !raid && !flying && !driving && !flattened();
  if (!free || !nearVendor() || destruction.watching) { talking = false; closeShop(); }
  if (shopping) shop.update(stock());
  $('talk').hidden = !talking;
  const text = !joined || !me.alive || raid || talking || shopping || flattened() ? ''
    : flying ? 'Espace : monter, Maj : descendre, E : sortir'
    : driving ? 'Espace : freiner, E : descendre'
    : nearVendor() ? 'E : parler au patron'
    : nearHeli() ? 'E : piloter l’hélicoptère'
    : nearCar() ? 'E : conduire la banana car' : '';
  $('prompt').hidden = !text;
  $('prompt').textContent = text;
}

// Tête du bot de secours, utilisé tant qu'aucun nextbot n'est importé.
const faceCanvas = document.createElement('canvas');
faceCanvas.width = faceCanvas.height = 512;
{
  const g = faceCanvas.getContext('2d');
  const dot = (x, y, rx, ry, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
  dot(256, 256, 240, 250, '#ffd21f');
  dot(165, 190, 68, 80, '#fff'); dot(347, 190, 68, 80, '#fff');
  dot(180, 200, 22, 26, '#000'); dot(332, 200, 22, 26, '#000');
  dot(256, 385, 115, 80, '#300');
  g.fillStyle = '#fff';
  for (let i = 0; i < 6; i++) g.fillRect(172 + i * 29, 318 + (i === 0 || i === 5 ? 14 : 0), 24, 36);
}
const faceURL = faceCanvas.toDataURL();
const imageURL = (def) => (def.image ? `/files/${def.image}` : faceURL);

// Grondement joué quand un bot n'a pas de son.
function droneBuffer() {
  const ctx = listener.context, len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const t = i / ctx.sampleRate;
    const f = Math.sin(2 * Math.PI * 70 * t) + Math.sin(2 * Math.PI * 74 * t) + .5 * Math.sin(2 * Math.PI * 211 * t);
    d[i] = Math.tanh(f * 2) * .35 * (.6 + .4 * Math.sin(2 * Math.PI * 4 * t));
  }
  return buf;
}

// Lit un GIF image par image dans une texture (Three.js n'affiche que la première sinon).
async function loadGif(url) {
  const gif = new GifReader(new Uint8Array(await (await fetch(url)).arrayBuffer()));
  const w = gif.width, h = gif.height, count = gif.numFrames();
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  const pixels = g.createImageData(w, h);
  const tex = new THREE.CanvasTexture(canvas);
  let index = -1, prev = null, saved = null, nextAt = 0;

  function step(now) {
    if (now < nextAt) return;
    index = (index + 1) % count;
    if (index === 0) pixels.data.fill(0);
    else if (prev.disposal === 2) { // efface la zone de l'image précédente
      for (let y = prev.y; y < Math.min(h, prev.y + prev.height); y++)
        pixels.data.fill(0, (y * w + prev.x) * 4, (y * w + Math.min(w, prev.x + prev.width)) * 4);
    } else if (prev.disposal === 3 && saved) pixels.data.set(saved); // revient à l'image d'avant
    const frame = gif.frameInfo(index);
    saved = frame.disposal === 3 ? pixels.data.slice() : null;
    gif.decodeAndBlitFrameRGBA(index, pixels.data);
    g.putImageData(pixels, 0, 0);
    tex.needsUpdate = true;
    prev = frame;
    // Délai en centièmes de seconde ; comme les navigateurs, 0 ou 1 devient 100 ms.
    nextAt = now + (frame.delay > 1 ? frame.delay * 10 : 100);
  }
  step(0);
  return { tex, step: count > 1 ? step : null };
}

function addBot(def) {
  const material = new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.05 });
  const sprite = new THREE.Sprite(material);
  sprite.visible = false;
  const bot = { def, sprite, audio: new THREE.PositionalAudio(listener), buffer: null, tx: null, tz: null, loaded: false, gone: false, animate: null, hp: BOT_HP, flash: 0, bar: makeBar(2) };
  scene.add(bot.bar.group);
  const showImage = (tex) => {
    if (bot.gone) return tex.dispose();
    tex.colorSpace = THREE.SRGBColorSpace;
    const ratio = tex.image.width / tex.image.height;
    const h = Math.min(4, 5 / ratio);
    sprite.scale.set(h * ratio, h, 1);
    material.map = tex;
    material.needsUpdate = true;
    bot.loaded = true;
  };
  const loadStill = () => new THREE.TextureLoader().load(imageURL(def), showImage);
  if (def.image?.endsWith('.gif')) {
    loadGif(imageURL(def)).then(({ tex, step }) => { bot.animate = step; showImage(tex); }, loadStill);
  } else loadStill();
  bot.audio.setDistanceModel('linear');
  bot.audio.setRefDistance(3);
  bot.audio.setMaxDistance(45);
  bot.audio.setLoop(true);
  sprite.add(bot.audio);
  const ready = (buf) => {
    if (bot.gone) return;
    bot.buffer = buf;
    bot.audio.setBuffer(buf);
    bot.audio.play();
  };
  if (def.sound) new THREE.AudioLoader().load(`/files/${def.sound}`, ready, undefined, () => ready(droneBuffer()));
  else ready(droneBuffer());
  scene.add(sprite);
  bots.set(def.id, bot);
}

function removeBot(id) {
  const b = bots.get(id);
  b.gone = true;
  if (b.audio.isPlaying) b.audio.stop();
  scene.remove(b.sprite);
  b.bar.dispose();
  b.sprite.material.map?.dispose();
  b.sprite.material.dispose();
  bots.delete(id);
}

// ---------- Autres joueurs ----------
const others = new Map(); // id -> { group, tx, ty, tz, yaw }
let names = new Map();
const bodyGeo = new THREE.CapsuleGeometry(0.4, 0.9, 6, 14);
const eyeGeo = new THREE.SphereGeometry(0.13, 16, 12);
const pupilGeo = new THREE.SphereGeometry(0.06, 12, 8);
const eyeMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
const pupilMat = new THREE.MeshLambertMaterial({ color: 0x111111 });

// Corps d'un joueur : capsule colorée avec deux yeux.
const playerColor = (id) => new THREE.Color().setHSL((id * 0.381) % 1, 0.75, 0.5);
function playerBody(id) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, new THREE.MeshLambertMaterial({ color: playerColor(id) }));
  body.position.y = 0.85;
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.15, 1.35, -0.31);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(side * 0.15, 1.35, -0.41);
    group.add(eye, pupil);
  }
  group.add(body);
  group.userData.dispose = () => { group.removeFromParent(); body.material.dispose(); };
  return group;
}

function addOther(id) {
  const group = new THREE.Group(), body = playerBody(id);
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d');
  g.font = '700 52px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = '#000'; g.fillStyle = '#fff';
  const label = names.get(id) ?? 'Joueur';
  g.strokeText(label, 256, 48, 490); g.fillText(label, 256, 48, 490);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) }));
  tag.scale.set(2.6, 0.49, 1);
  tag.position.y = 2.15;
  const bar = makeBar(1.2);
  bar.group.position.y = 1.95;
  const hand = new THREE.Group();
  hand.position.set(0.42, 1.05, -0.35);
  hand.scale.setScalar(1.3);
  const boots = makeBoots(); // bottes boostées, visibles seulement si le joueur les a
  boots.visible = false;
  body.add(boots);
  group.add(body, tag, bar.group, hand);
  scene.add(group);
  const o = { group, body, boots, tag, bar, hand, held: -1, fresh: true };
  others.set(id, o);
  return o;
}
function removeOther(id) {
  removeDoll(id);
  const o = others.get(id);
  scene.remove(o.group);
  o.body.userData.dispose();
  o.tag.material.map.dispose(); o.tag.material.dispose();
  o.bar.dispose();
  others.delete(id);
}

// ---------- Joueurs projetés par un coup de livre ----------
const dolls = new Map(); // id -> pantin
const thrown = () => me.alive && dolls.has(me.id);

function throwPlayer(m) {
  removeDoll(m.id);
  const o = others.get(m.id), mine = m.id === me.id;
  if (!mine && !o) return;
  const root = throwBody(mine && !driving ? me : m, m.dx, m.dz);
  dolls.set(m.id, makeRagdoll(scene, playerColor(m.id), root, mine ? me.yaw : o.yaw));
  if (!mine) return;
  driving = null;
  if (!weapon) equip(owned()[0] ?? null); // éjecté d'une voiture
}
function removeDoll(id) {
  dolls.get(id)?.dispose();
  dolls.delete(id);
}
function updateDolls(dt) {
  for (const [id, doll] of dolls) {
    const { root } = doll, mine = id === me.id, o = others.get(id), alive = mine ? me.alive : o?.alive;
    const done = stepThrown(root, dt);
    if (alive && mine) {
      Object.assign(me, { x: root.x, y: root.y, z: root.z, vy: 0, grounded: root.grounded });
      if (done) { removeDoll(id); continue; }
    } else if (alive) {
      // La chute est calculée par le navigateur du joueur : on se recale doucement dessus.
      const k = root.age > 0.3 ? 1 - Math.exp(-5 * dt) : 0;
      root.x += (o.tx - root.x) * k; root.y += (o.ty - root.y) * k; root.z += (o.tz - root.z) * k;
      o.group.position.set(root.x, root.y, root.z);
      if (root.age > 0.8 && o.alive !== 2) { removeDoll(id); continue; }
    } else if (root.age > 6 || (!mine && !o)) { removeDoll(id); continue; }
    doll.update(dt);
  }
}

// ---------- Amongus, nuke et avion ----------
const hunters = new Map(); // id -> { group, bar, audio, to, hp, target }
function syncHunters(list) {
  const ids = new Set(list.map((h) => h[0]));
  for (const [id, h] of hunters) if (!ids.has(id)) {
    if (h.audio.isPlaying) h.audio.stop();
    h.bar.dispose();
    scene.remove(h.group);
    hunters.delete(id);
  }
  for (const [id, x, y, z, hp, target] of list) {
    let h = hunters.get(id);
    if (!h) {
      const group = new THREE.Group(), body = makeHunter(), bar = makeBar(1.6);
      bar.group.position.y = 3.4;
      group.add(body, bar.group);
      group.position.set(x, y, z);
      scene.add(group);
      h = { group, body, bar, audio: sounds.loop('stalk', group), hp: 0 };
      hunters.set(id, h);
    }
    if (hp > 0 && h.hp === 0) h.group.position.set(x, y, z); // il vient d'arriver : pas de glissade
    Object.assign(h, { to: { x, y, z }, hp, target });
    h.bar.set(hp / BOT_HP);
    h.bar.group.visible = hp < BOT_HP;
    h.group.visible = hp > 0;
  }
}
// Renvoie la distance de celui qui me traque.
function updateHunters(now, k) {
  let near = Infinity;
  for (const h of hunters.values()) {
    const p = h.group.position, dx = h.to.x - p.x, dz = h.to.z - p.z;
    h.audio.setVolume(joined && h.hp > 0 ? 0.9 : 0);
    if (Math.hypot(dx, dz) > 0.05) {
      const yaw = Math.atan2(-dx, -dz), r = h.body.rotation;
      r.y += Math.atan2(Math.sin(yaw - r.y), Math.cos(yaw - r.y)) * k;
      r.z = Math.sin(now / 70) * 0.12; // il se dandine en courant
    }
    p.lerp(h.to, k);
    if (h.hp > 0 && h.target === me.id) near = Math.min(near, Math.hypot(p.x - me.x, (p.y - me.y) * 2, p.z - me.z));
  }
  return near;
}

let shake = 0; // secousse de la caméra près d'une explosion, de 0 à 1
function shakeCamera(dt) {
  shake *= Math.exp(-4.5 * dt);
  if (shake < 0.01 || destruction.watching || raid) return;
  const jolt = (n) => (Math.random() - 0.5) * n * shake;
  camera.position.y += jolt(0.35);
  camera.rotation.x += jolt(0.07);
  camera.rotation.y += jolt(0.07);
  camera.rotation.z += jolt(0.1);
}

let alertUntil = 0, nuke = null; // nuke : { by, at, beep } pendant le compte à rebours
function showAlert(text, ms) {
  $('alert').textContent = text;
  alertUntil = performance.now() + ms;
}
function updateAlert(now) {
  if (nuke) {
    const left = Math.max(0, Math.ceil((nuke.at - now) / 1000));
    if (left !== nuke.beep) {
      nuke.beep = left;
      showAlert(`Nuke de ${nuke.by} dans ${left} s`, 1500);
      if (joined) sounds.here('siren');
    }
  }
  $('alert').hidden = now > alertUntil;
}

let flight = null; // avion en vol : { group, audio, x, z, dx, dz, start }
function updatePlane(now) {
  if (!flight) return;
  const d = ((now - flight.start) / 1000) * PLANE.speed - PLANE.reach;
  if (d > PLANE.reach) {
    if (flight.audio.isPlaying) flight.audio.stop();
    scene.remove(flight.group);
    flight = null;
    return;
  }
  flight.group.position.set(flight.x + flight.dx * d, PLANE.y, flight.z + flight.dz * d);
}
const drops = new Map(); // id -> { group, chute, gun, to }
function syncDrops(list) {
  const ids = new Set(list.map((d) => d[0]));
  for (const [id, d] of drops) if (!ids.has(id)) { scene.remove(d.group); drops.delete(id); }
  for (const [id, x, y, z] of list) {
    let d = drops.get(id);
    if (!d) {
      d = makeDrop(makeWeapon('sniper'));
      d.group.position.set(x, y, z);
      scene.add(d.group);
      drops.set(id, d);
    }
    d.chute.visible = !d.to || y < d.to.y; // le parachute disparaît au sol
    d.to = { x, y, z };
  }
}
function updateDrops(now, k) {
  for (const d of drops.values()) { d.group.position.lerp(d.to, k); d.gun.rotation.y = now / 900; }
}

// ---------- Lunette du sniper (clic droit) ----------
const FOV = camera.fov;
let aiming = false; // clic droit enfoncé
const scoped = () => aiming && me.alive && !!WEAPONS[weapon]?.zoom && !menuOpen && !flying && !driving && !thrown() && !flattened();
// Plus on zoome, plus la souris est lente.
const look = () => 0.0022 * (camera.fov / FOV);
function updateScope() {
  if (destruction.watching || raid) return;
  const on = scoped(), fov = on ? WEAPONS[weapon].zoom : FOV;
  $('scope').hidden = !on;
  $('cross').hidden = on;
  if (camera.fov === fov) return;
  camera.fov = fov;
  camera.far = on ? 330 : 200; // on voit plus loin dans la lunette
  scene.fog.near = on ? 80 : 30;
  scene.fog.far = on ? 320 : 135;
  camera.updateProjectionMatrix();
}

// ---------- Tchat ----------
let chatting = false;
function openChat() {
  chatting = true;
  firing = aiming = false;
  keys.clear();
  $('chat').classList.add('open');
  $('chatForm').hidden = false;
  $('chatInput').focus();
}
function closeChat() {
  if (!chatting) return;
  chatting = false;
  $('chatInput').value = '';
  $('chatForm').hidden = true;
  $('chat').classList.remove('open');
}
$('chatForm').onsubmit = (e) => {
  e.preventDefault();
  const text = $('chatInput').value.trim();
  if (text) send({ type: 'chat', text });
  closeChat();
};
$('chatInput').onblur = closeChat;
$('chatInput').onkeydown = (e) => {
  e.stopPropagation(); // les lettres tapées ne font pas bouger le joueur
  if (e.code === 'Escape') { chatClosedAt = performance.now(); closeChat(); }
};
let chatClosedAt = -1e9; // Échap libère aussi la souris : il ne faut pas ouvrir le menu pour autant
function addChat({ id, name, text }) {
  const li = document.createElement('li'), who = document.createElement('b');
  who.textContent = name;
  who.style.color = `#${playerColor(id).offsetHSL(0, 0, 0.15).getHexString()}`;
  li.append(who, text);
  $('chatLog').append(li);
  while ($('chatLog').children.length > 8) $('chatLog').firstChild.remove();
  setTimeout(() => li.classList.add('old'), 12000);
}

// ---------- Console admin (touche ²) ----------
let consoleOpen = false, admin = false, god = false;
const isConsoleKey = (e) => e.code === 'Backquote' || e.key === '²';
function openConsole() {
  consoleOpen = true;
  firing = aiming = false;
  keys.clear();
  $('console').hidden = false;
  $('consoleInput').focus();
}
function closeConsole() {
  if (!consoleOpen) return;
  consoleOpen = false;
  $('consoleInput').value = '';
  $('console').hidden = true;
}
function logConsole(text, bad) {
  const li = document.createElement('li');
  li.textContent = text;
  li.classList.toggle('bad', !!bad);
  $('consoleLog').append(li);
  while ($('consoleLog').children.length > 6) $('consoleLog').firstChild.remove();
}
function setAdmin(on) {
  admin = on;
  const input = $('consoleInput');
  input.type = on ? 'text' : 'password';
  input.placeholder = on ? 'Commande, par exemple addmoney 50' : 'Mot de passe';
  input.setAttribute('aria-label', on ? 'Commande' : 'Mot de passe');
}
$('console').onsubmit = (e) => {
  e.preventDefault();
  const text = $('consoleInput').value;
  $('consoleInput').value = '';
  if (!text.trim()) return;
  if (!admin) return send({ type: 'login', password: text.trim().replace(/^CONSOLE_PASSWORD=/, '') }); // au cas où toute la ligne est collée
  logConsole(`> ${text}`);
  send({ type: 'command', line: text });
};
$('consoleInput').onblur = closeConsole;
$('consoleInput').onkeydown = (e) => {
  e.stopPropagation();
  if (isConsoleKey(e)) { e.preventDefault(); closeConsole(); }
  if (e.code === 'Escape') { chatClosedAt = performance.now(); closeConsole(); }
};

// ---------- Joueurs écrasés par une voiture ----------
let flatUntil = 0, myFlat = null; // myFlat : mon propre corps, visible seulement quand je suis aplati
const flattened = () => me.alive && performance.now() < flatUntil;
// Écrase le corps en galette, ou le regonfle.
const squash = (body, flat, dt) => {
  const s = body.scale, k = 1 - Math.exp(-(flat ? 30 : 12) * dt);
  s.y += ((flat ? 0.08 : 1) - s.y) * k;
  s.x = s.z = 1 + (1 - s.y) * 0.8;
};
function updateFlat(dt) {
  const flat = flattened();
  $('flat').hidden = !flat;
  if (flat && !myFlat) { myFlat = playerBody(me.id); scene.add(myFlat); }
  if (!flat && myFlat) { myFlat.userData.dispose(); myFlat = null; }
  if (!myFlat) return;
  squash(myFlat, true, dt);
  myFlat.position.set(me.x, me.y + 0.02, me.z);
  myFlat.rotation.y = me.yaw;
}

// ---------- Réseau ----------
const me = { id: null, x: SIZE_X / 2, y: 0, z: SIZE_Z / 2, vy: 0, yaw: 0, pitch: 0, alive: false, grounded: true, stamina: 1, tired: false };
const keys = new Set();
let ws, joined = false, menuOpen = true, scareAudio = null, serverTime = 0, version = null;

// ---------- Armes du joueur ----------
let ammo = {}, weapon = null, firing = false, nextShot = 0, kick = 0, swing = 1; // swing : avancée du coup de livre, de 0 à 1
const viewModels = Object.fromEntries(ORDER.map((type) => {
  const m = makeWeapon(type);
  m.scale.setScalar(0.6);
  m.visible = false;
  camera.add(m);
  return [type, m];
}));
const grenades = new Map(); // id -> mesh
const grenadeGeo = new THREE.SphereGeometry(0.13, 12, 8);
const grenadeMat = new THREE.MeshLambertMaterial({ color: 0x2f3d1f });

// ---------- Vengeance : caméra sur le tueur et tomates ----------
let revenge = null; // { id, at, yaw, angle, lookX, lookY, until, nextThrow }
function startRevenge(m) {
  const o = others.get(m.byId);
  if (!o) return;
  revenge = {
    id: m.byId, at: o.group.position.clone(), yaw: o.yaw, angle: o.yaw, lookX: 0, lookY: 0,
    until: performance.now() + m.wait, nextThrow: performance.now() + 300,
  };
  firing = false;
  $('revengeText').textContent = `${m.by} t’a tué après ${(m.time / 1000).toFixed(1)} s`;
  $('revenge').hidden = false;
}
function stopRevenge() {
  revenge = null;
  $('revenge').hidden = true;
}
function updateRevenge(now, dt) {
  const r = revenge, o = others.get(r.id);
  if (o?.alive) { r.at.copy(o.group.position); r.yaw = o.yaw; }
  // La caméra reste devant le visage du tueur, avec un peu de retard quand il tourne.
  const turn = Math.atan2(Math.sin(r.yaw - r.angle), Math.cos(r.yaw - r.angle));
  r.angle += turn * (1 - Math.exp(-4 * dt));
  const dx = -Math.sin(r.angle), dz = -Math.cos(r.angle), y = r.at.y + 1.7;
  let dist = 0.6;
  while (dist < 4.5 && !solid(r.at.x + dx * (dist + 0.4), y, r.at.z + dz * (dist + 0.4))) dist += 0.1;
  camera.position.set(r.at.x + dx * dist, y, r.at.z + dz * dist);
  const yaw = r.angle + Math.PI + r.lookX;
  const pitch = Math.atan2(r.at.y + 1 - y, dist) + r.lookY;
  camera.rotation.set(pitch, yaw, 0);
  $('revengeTime').textContent = Math.max(0, Math.ceil((r.until - now) / 1000));

  if (firing && !menuOpen && now >= r.nextThrow && o?.alive) {
    r.nextThrow = now + 500;
    const { x, y: cy, z } = camera.position;
    send({ type: 'tomato', x, y: cy, z, yaw, pitch });
    sounds.here('throw');
  }
}
function addStain() {
  const c = makeStain();
  c.className = 'stain';
  c.style.left = `${25 + Math.random() * 50}%`;
  c.style.top = `${30 + Math.random() * 40}%`;
  c.style.rotate = `${Math.random() * 30 - 15}deg`;
  $('stains').append(c);
  if ($('stains').children.length > 3) $('stains').firstChild.remove(); // l'écran n'est jamais caché en entier
  setTimeout(() => c.remove(), 7000);
}

function equip(type) {
  weapon = type && !raid && !flying && !driving && ammo[type] > 0 ? type : null;
  for (const t of ORDER) viewModels[t].visible = t === weapon;
  showAmmo();
}
function showAmmo() {
  $('ammo').hidden = !weapon;
  if (!weapon) return;
  $('ammoCount').textContent = WEAPONS[weapon].melee ? '' : ammo[weapon];
  $('ammoName').textContent = WEAPONS[weapon].name;
}
const owned = () => ORDER.filter((t) => ammo[t] > 0);
function cycle(step) {
  const list = owned();
  if (list.length) equip(list[(list.indexOf(weapon) + step + list.length) % list.length]);
}
const sendMove = () => send({ type: 'move', x: me.x, y: me.y, z: me.z, yaw: me.yaw, weapon, down: thrown() });
function fire(now) {
  if (!firing || !weapon || thrown() || flattened() || menuOpen || now < nextShot) return;
  nextShot = now + WEAPONS[weapon].cooldown;
  sendMove();
  // serverTime - 70 : instant affiché à l'écran, en comptant le lissage des mouvements.
  send({ type: 'shoot', weapon, yaw: me.yaw, pitch: me.pitch, t: serverTime - 70, aim: scoped() });
  if (weapon === 'rifle') sounds.burst(me.id, null);
  else if (WEAPONS[weapon].melee) { // le livre ne s'use pas
    sounds.here('throw');
    swing = 0;
    return;
  } else sounds.here(weapon);
  kick = 1;
  ammo[weapon]--;
  if (ammo[weapon] > 0) showAmmo();
  else equip(owned()[0] ?? null);
}
const pulse = (id, from, ms) => $(id).animate([{ opacity: from }, { opacity: 0 }], ms);

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.onopen = () => {
    $('status').textContent = '';
    if (joined) join(); // reconnexion en pleine partie
  };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    handlers[m.type]?.(m);
  };
  ws.onclose = () => {
    setAdmin(false);
    handlers.god({ on: false });
    destruction.stop();
    nuke = null;
    stopRaid();
    me.alive = false;
    flying = driving = null;
    equip(null);
    stopRevenge();
    if (joined) openMenu();
    $('status').textContent = 'Connexion perdue, nouvelle tentative…';
    setTimeout(connect, 2000);
  };
}
const send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
const join = () => send({ type: 'join', name: $('nick').value });

const handlers = {
  hello(m) {
    if (version && version !== m.version) location.reload(); // le jeu a été mis à jour
    version = m.version;
  },
  bots(m) {
    const ids = new Set(m.bots.map((b) => b.id));
    for (const id of [...bots.keys()]) if (!ids.has(id)) removeBot(id);
    for (const def of m.bots) if (!bots.has(def.id)) addBot(def);
    $('codeBox').hidden = !m.locked;
    showBotList(m.bots, m.custom);
  },
  players(m) {
    names = new Map(m.players.map((p) => [p.id, p.name]));
    for (const id of [...others.keys()]) if (!names.has(id)) removeOther(id);
  },
  welcome(m) { me.id = m.id; },
  full() {
    joined = false;
    openMenu();
    $('status').textContent = 'La partie est pleine, réessaie plus tard.';
  },
  pilot(m) {
    if (m.on) {
      flying = { x: m.x, y: m.y, z: m.z, vx: 0, vy: 0, vz: 0, yaw: m.yaw, pitch: 0, roll: 0 };
      me.yaw = m.yaw;
      me.pitch = -0.15;
      equip(null);
    } else {
      flying = null;
      Object.assign(me, { x: m.x, y: m.y, z: m.z, vy: 0, grounded: false });
      equip(owned()[0] ?? null);
    }
  },
  raid(m) {
    if (m.on) return startRaid(m);
    if (!raid) return;
    if (m.on === undefined) {
      raid.left = m.left;
      showMissiles();
      return sounds.here('rpg');
    }
    stopRaid();
    Object.assign(me, { x: m.x, y: m.y, z: m.z, vy: 0, grounded: false });
    equip(owned()[0] ?? null);
  },
  raider(m) {
    if (!joined || m.id === me.id) return;
    showAlert(`${m.by} bombarde depuis le ciel !`, 4000);
    sounds.here('siren');
  },
  note(m) { addFeed(m.text); },
  bump(m) { if (driving) nudge(driving, m.px, m.pz); },
  clang(m) { if (joined) sounds.at('clang', new THREE.Vector3(m.x, m.y, m.z)); },
  wreck(m) { addFeed(`${m.by} a explosé une banana car`); },
  purse(m) {
    if (m.coins > purse.coins) {
      sounds.here('coin');
      $('purse').firstElementChild.animate([{ transform: 'scale(1.7) rotate(-180deg)' }, { transform: 'none' }], { duration: 500, easing: 'ease-out' });
    }
    purse = m;
    showPurse();
  },
  crash(m) { addFeed(`${m.by} a explosé l’hélicoptère, de retour dans ${HELI.respawn / 1000} s`); },
  drive(m) {
    if (m.on) {
      driving = { id: m.id, x: m.x, y: m.y, z: m.z, yaw: m.yaw, v: 0, vy: 0, px: 0, pz: 0, steer: 0 };
      bumps.clear();
      Object.assign(me, { x: m.x, y: m.y, z: m.z, yaw: m.yaw, pitch: -0.12 });
      equip(null);
    } else {
      driving = null;
      Object.assign(me, { x: m.x, y: m.y, z: m.z, vy: 0, grounded: false });
      equip(owned()[0] ?? null);
    }
  },
  spawn(m) {
    stopRaid();
    flying = driving = null;
    Object.assign(me, { x: m.x, y: m.y, z: m.z, vy: 0, fly: null, pitch: 0, alive: true, stamina: 1, tired: false });
    me.yaw = openYaw(m.x, m.z);
    $('scare').hidden = true;
    stopRevenge();
    $('stains').replaceChildren();
    stopScareSound();
    removeDoll(me.id);
    flatUntil = 0;
    ammo = { book: 1 };
    equip('book');
    showHealth(PLAYER_HP);
  },
  ammo(m) {
    ammo = m.ammo;
    if (m.got) {
      sounds.here('pickup');
      addFeed(`${WEAPONS[m.got].name} ramassé`);
    }
    equip(weapon && weapon !== 'book' && ammo[weapon] > 0 ? weapon : m.got ?? owned()[0] ?? null);
  },
  god(m) {
    god = m.on;
    $('god').hidden = !god;
  },
  console(m) {
    if (m.ok !== admin) setAdmin(m.ok);
    logConsole(m.text, !m.ok);
  },
  knock: throwPlayer,
  hunted() {
    showAlert('Un amongus te traque !', 4000);
    sounds.here('siren');
  },
  nuke(m) {
    nuke = { by: m.by, at: performance.now() + m.ms, beep: -1 };
    if (m.id === me.id) closeShop();
  },
  nuked(m) {
    nuke = null;
    alertUntil = 0;
    destruction.start(performance.now());
    firing = aiming = talking = false;
    if (joined) addFeed(`La nuke de ${m.by} a tout rasé`);
  },
  plane(m) {
    const group = makePlane();
    group.position.set(m.x - m.dx * PLANE.reach, PLANE.y, m.z - m.dz * PLANE.reach);
    group.lookAt(m.x, PLANE.y, m.z);
    scene.add(group);
    const audio = sounds.loop('motor', group);
    audio.setMaxDistance(220);
    audio.setPlaybackRate(1.7);
    audio.setVolume(joined ? 0.8 : 0);
    flight = { group, audio, ...m, start: performance.now() };
    if (joined) addFeed('Un avion arrive pour larguer un sniper');
  },
  chat(m) { if (joined) addChat(m); },
  flat(m) {
    const o = others.get(m.id), mine = m.id === me.id;
    if (mine) { flatUntil = performance.now() + m.ms; me.fly = null; firing = false; }
    if (!joined) return;
    if (mine) sounds.here('squash'); else if (o) sounds.at('squash', o.group.position);
  },
  walls: syncWalls,
  pieces: syncPieces,
  blast(m) { if (me.alive && !flying && !driving && !thrown() && !flattened()) launch(me, m, me.speed); },
  shot(m) {
    if (!joined) return;
    const from = new THREE.Vector3(...m.from);
    if (m.weapon === 'book') {
      const o = others.get(m.id);
      if (o) { o.swing = 0; sounds.at('throw', from); }
      if (m.smack) { if (o) sounds.at('smack', from); else sounds.here('smack'); }
    } else if (m.weapon === 'gun') {
      heli.shotAt = performance.now();
      if (m.id !== me.id) sounds.at('gun', from);
    } else if (m.id === me.id) { // part du canon affiché à l'écran
      from.copy(camera.localToWorld(new THREE.Vector3(0.22, -0.16, -0.8)));
    } else {
      from.y -= 0.5;
      if (m.weapon === 'rifle') sounds.burst(m.id, from);
      else sounds.at(m.weapon, from);
    }
    for (const end of m.ends) effects.tracer(from, new THREE.Vector3(...end));
  },
  heal() {
    sounds.here('pickup');
    addFeed('Medkit ramassé, vie au maximum');
  },
  splat(m) {
    const at = new THREE.Vector3(m.x, m.y, m.z);
    effects.splat(at);
    if (!joined) return;
    sounds.at('splat', at);
    if (m.on === me.id && m.eyes && me.alive) {
      addStain();
      sounds.here('splat');
    }
    if (m.by === me.id && m.on) {
      $('hitmark').classList.toggle('kill', m.eyes);
      pulse('hitmark', 1, m.eyes ? 600 : 200);
      if (m.eyes) addFeed(`En plein dans les yeux de ${names.get(m.on) ?? 'ton tueur'} !`);
    }
  },
  boom(m) {
    const at = new THREE.Vector3(m.x, m.y, m.z);
    effects.boom(at, m.size);
    if (!joined) return;
    for (const name of m.size > 1.2 ? ['boom', 'rumble'] : ['boom']) {
      if (raid) sounds.here(name); else sounds.at(name, at); // du ciel, un son situé serait trop loin
    }
    shake = Math.min(1, shake + m.size * Math.max(0, 1 - camera.position.distanceTo(at) / (28 * m.size)));
  },
  hurt() { pulse('pain', 0.45, 300); },
  hit(m) {
    $('hitmark').classList.toggle('kill', m.killed);
    pulse('hitmark', 1, m.killed ? 500 : 200);
  },
  kill(m) { addFeed(`${m.by} a tué ${m.who}${m.bot ? ', de retour dans 15 s' : ''}`); },
  killed(m) {
    me.alive = false;
    flying = driving = null;
    equip(null);
    showHealth(0);
    if (m.by && !m.nuke && !m.raid) return startRevenge(m);
    $('scareImg').hidden = true;
    const how = m.nuke ? `La nuke de ${m.by} t’a rasé` : m.raid ? `Un missile de ${m.by} t’est tombé dessus` : 'Tu t’es fait sauter toi-même';
    $('scareText').textContent = `${how} après ${(m.time / 1000).toFixed(1)} s`;
    $('scare').hidden = false;
  },
  caught(m) {
    me.alive = false;
    flying = driving = null;
    equip(null);
    $('scareImg').hidden = false;
    if (m.hunter) {
      $('scareImg').src = hunterPortrait() || faceURL;
      $('scareText').textContent = `L’amongus t’a eu après ${(m.time / 1000).toFixed(1)} s`;
      $('scare').hidden = false;
      stopScareSound();
      sounds.here('smack');
      return;
    }
    const b = bots.get(m.bot);
    if (!b) return;
    $('scareImg').src = imageURL(b.def);
    $('scareText').textContent = `${b.def.name} t’a eu après ${(m.time / 1000).toFixed(1)} s`;
    $('scare').hidden = false;
    stopScareSound();
    if (b.buffer) {
      scareAudio = new THREE.Audio(listener);
      scareAudio.setBuffer(b.buffer);
      scareAudio.play();
    }
  },
  state(m) {
    serverTime = m.t;
    for (const [id, x, y, z, hp] of m.b) {
      const b = bots.get(id);
      if (!b) continue;
      if (hp > 0 && hp < b.hp) b.flash = 1;
      if (hp > 0 && b.hp === 0) b.fresh = true; // de retour ailleurs : pas de glissade
      Object.assign(b, { tx: x, ty: y, tz: z, hp });
      b.bar.set(hp / BOT_HP);
    }
    pickups.sync(m.k);
    syncCars(m.c);
    syncHunters(m.a);
    syncDrops(m.d);
    {
      const [x, y, z, yaw, pitch, roll, hp, pilot] = m.h;
      if ((hp > 0 && heli.hp === 0) || Math.hypot(x - heli.to.x, z - heli.to.z) > 8) heli.fresh = true;
      Object.assign(heli, { to: { x, y, z, yaw, pitch, roll }, hp, pilot });
      heli.bar.set(hp / HELI.hp);
    }
    const flying = new Set(m.g.map((g) => g[0]));
    for (const [id, mesh] of grenades) if (!flying.has(id)) { scene.remove(mesh); grenades.delete(id); }
    for (const [id, x, y, z, kind] of m.g) { // 0 : grenade, 1 : tomate, 2 : roquette, 3 : missile
      let mesh = grenades.get(id);
      if (!mesh) {
        mesh = kind === 3 ? missile.clone() : kind === 2 ? makeRocket() : kind ? makeTomato() : new THREE.Mesh(grenadeGeo, grenadeMat);
        mesh.position.set(x, y, z);
        grenades.set(id, mesh);
        scene.add(mesh);
      }
      const to = new THREE.Vector3(x, y, z);
      if (kind === 2) {
        mesh.userData.rocket = true;
        if (mesh.userData.to && to.distanceTo(mesh.userData.to) > 0.1) mesh.lookAt(mesh.position.clone().add(to).sub(mesh.userData.to));
      }
      if (kind === 3) mesh.userData.missile = true;
      mesh.userData.to = to;
    }
    for (const [id, x, y, z, yaw, alive, , , hp, , held, boots] of m.p) {
      if (id === me.id) { showHealth(hp); continue; }
      const o = others.get(id) ?? addOther(id);
      if (alive && !o.alive) { o.fresh = true; removeDoll(id); } // réapparition : pas de glissade
      Object.assign(o, { tx: x, ty: y, tz: z, yaw, alive });
      o.group.visible = !!alive && alive !== 4; // 4 : dans le ciel
      o.boots.visible = !!boots;
      o.bar.set(hp / PLAYER_HP);
      o.bar.group.visible = hp < PLAYER_HP;
      if (held !== o.held) {
        o.held = held;
        o.hand.clear();
        if (held >= 0) o.hand.add(makeWeapon(ORDER[held]));
      }
    }
    showScores(m.p);
  },
};
function stopScareSound() {
  if (scareAudio?.isPlaying) scareAudio.stop();
  scareAudio = null;
}

function showHealth(hp) {
  $('health').firstElementChild.style.transform = `scaleX(${hp / PLAYER_HP})`;
  $('health').classList.toggle('low', hp <= 35);
  $('hp').textContent = hp;
}
function addFeed(text) {
  const li = document.createElement('li');
  li.textContent = text;
  $('feed').append(li);
  while ($('feed').children.length > 5) $('feed').firstChild.remove();
  setTimeout(() => li.remove(), 5000);
}

function showScores(list) {
  const mine = list.find((p) => p[0] === me.id);
  if (mine) $('timer').textContent = (mine[6] / 1000).toFixed(1);
  const rows = [...list].sort((a, b) => b[7] - a[7]).slice(0, 10).map((p) => {
    const li = document.createElement('li');
    if (p[0] === me.id) li.classList.add('me');
    if (!p[5]) li.classList.add('dead');
    const n = document.createElement('span'), s = document.createElement('span');
    n.textContent = names.get(p[0]) ?? '';
    s.textContent = `${p[9]} 💀  ${Math.floor(p[7] / 1000)} s`;
    li.append(n, s);
    return li;
  });
  $('scores').replaceChildren(...rows);
}

// ---------- Menu et formulaire ----------
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* stockage bloqué */ } },
};
$('nick').value = store.get('nick') ?? '';
$('volume').value = store.get('volume') ?? 0.7;
const setVolume = () => { listener.setMasterVolume(Number($('volume').value)); store.set('volume', $('volume').value); };
$('volume').oninput = setVolume;
setVolume();

const lockPointer = () => !raid && Promise.resolve($('view').requestPointerLock?.()).catch(() => {});
function openMenu() {
  menuOpen = true;
  closeChat();
  closeConsole();
  closeShop();
  aiming = false;
  firing = false;
  keys.clear();
  if (document.pointerLockElement) document.exitPointerLock();
  $('menu').hidden = false;
  $('hud').hidden = !joined;
  $('playBtn').textContent = joined ? 'Reprendre' : 'Jouer';
  $('nick').disabled = joined;
  if (joined) $('status').textContent = 'Attention, la partie continue !';
}
$('playForm').onsubmit = (e) => {
  e.preventDefault();
  if (ws.readyState !== 1) return;
  store.set('nick', $('nick').value);
  listener.context.resume();
  if (!joined) { joined = true; join(); }
  menuOpen = false;
  $('menu').hidden = true;
  $('hud').hidden = false;
  $('status').textContent = '';
  document.activeElement?.blur();
  lockPointer();
};
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement || menuOpen || chatting || consoleOpen || shopping || raid || performance.now() - chatClosedAt < 500) return;
  openMenu();
});

function showBotList(list, custom) {
  $('botList').replaceChildren(...list.map((def) => {
    const li = document.createElement('li');
    const img = document.createElement('img');
    img.src = imageURL(def); img.alt = '';
    const who = document.createElement('div');
    who.className = 'who';
    who.textContent = def.name;
    const small = document.createElement('small');
    small.textContent = custom
      ? `Vitesse ${def.speed}${def.sound ? '' : ', son par défaut'}`
      : 'Bot de secours, disparaît dès que tu importes le tien';
    who.append(small);
    li.append(img, who);
    if (custom) {
      const del = document.createElement('button');
      del.textContent = 'Supprimer';
      del.setAttribute('aria-label', `Supprimer ${def.name}`);
      del.onclick = async () => {
        if (!confirm(`Supprimer ${def.name} pour tout le monde ?`)) return;
        del.disabled = true;
        if (!await api(`/api/bots/${def.id}`, { method: 'DELETE' })) del.disabled = false;
      };
      li.append(del);
    }
    return li;
  }));
}

function formMsg(text, err = false) {
  $('formMsg').textContent = text;
  $('formMsg').classList.toggle('err', err);
}
async function api(url, options) {
  try {
    const res = await fetch(url, { ...options, headers: { 'x-admin-code': encodeURIComponent($('code').value) } });
    if (res.ok) { formMsg(''); return true; }
    formMsg((await res.json()).error, true);
  } catch {
    formMsg('Le serveur ne répond pas, réessaie.', true);
  }
  return false;
}

const showSpeed = () => {
  const v = Number($('speed').value);
  $('speedOut').textContent = `${v} (${v <= WALK ? 'lent' : v < 9.5 ? 'normal' : v <= SPRINT ? 'rapide' : 'plus rapide que ton sprint'})`;
};
$('speed').oninput = showSpeed;
showSpeed();

let previewURL = null;
function showPreview() {
  if (previewURL) URL.revokeObjectURL(previewURL);
  const f = $('image').files[0];
  previewURL = f ? URL.createObjectURL(f) : null;
  $('preview').hidden = !f;
  $('imageText').hidden = !!f;
  if (f) {
    $('preview').src = previewURL;
    if (!$('botName').value) $('botName').value = f.name.replace(/\.[^.]+$/, '').slice(0, 24);
  }
}
$('image').onchange = showPreview;
const drop = document.querySelector('.drop');
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  if (e.dataTransfer.files.length) { $('image').files = e.dataTransfer.files; showPreview(); }
};
$('botForm').onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target;
  const name = $('botName').value;
  const data = new FormData(form);
  if (!$('sound').files.length) data.delete('sound');
  $('addBtn').disabled = true;
  formMsg('Envoi…');
  if (await api('/api/bots', { method: 'POST', body: data })) {
    const code = $('code').value;
    form.reset();
    $('code').value = code;
    showPreview(); showSpeed();
    formMsg(`${name} est dans la partie.`);
  }
  $('addBtn').disabled = false;
};

// ---------- Contrôles (e.code = position physique : marche en AZERTY et QWERTY) ----------
addEventListener('keydown', (e) => {
  if (menuOpen) return;
  if (shopping) { // les touches servent aux boutons de la boutique
    if (e.code === 'Escape' || e.code === 'KeyE') closeShop();
    return;
  }
  if (e.code === 'Escape') return openMenu();
  if (isConsoleKey(e)) { e.preventDefault(); return openConsole(); }
  if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); return openChat(); }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (talking && /^Digit[12]$/.test(e.code)) {
    talking = false;
    if (e.code === 'Digit1') openShop();
    return;
  }
  const slot = /^Digit([1-7])$/.exec(e.code);
  if (slot && ammo[ORDER[slot[1] - 1]] > 0) equip(ORDER[slot[1] - 1]);
  if (e.code === 'KeyE' && !e.repeat && me.alive) interact();
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); firing = aiming = false; });
$('view').addEventListener('mousedown', (e) => {
  if (raid) {
    if (e.button !== 0 || menuOpen || !raid.left) return;
    sky.point(e.clientX, e.clientY);
    const { x, z } = sky.aim();
    return send({ type: 'missile', x, z });
  }
  if (e.button === 2 && !menuOpen) aiming = true;
  if (e.button !== 0 || menuOpen) return;
  firing = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) firing = false; if (e.button === 2) aiming = false; });
$('view').addEventListener('contextmenu', (e) => e.preventDefault());
$('view').addEventListener('wheel', (e) => { if (!menuOpen && e.deltaY) cycle(Math.sign(e.deltaY)); }, { passive: true });
$('view').addEventListener('click', () => { if (!menuOpen && !document.pointerLockElement) lockPointer(); });
addEventListener('mousemove', (e) => {
  if (raid) return sky.point(e.clientX, e.clientY);
  // Sans capture de la souris (refusée par certains navigateurs), on regarde en glissant.
  if (menuOpen || shopping || (!document.pointerLockElement && !e.buttons)) return;
  if (revenge) {
    revenge.lookX = Math.max(-1, Math.min(1, revenge.lookX - e.movementX * 0.0022));
    revenge.lookY = Math.max(-0.8, Math.min(0.8, revenge.lookY - e.movementY * 0.0022));
    return;
  }
  me.yaw -= e.movementX * look();
  me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - e.movementY * look()));
});

// ---------- Physique ----------
// Direction la plus dégagée, pour ne pas apparaître face à un mur.
function openYaw(x, z) {
  let best = 0, bestLen = -1;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    let len = 0;
    while (len < 60 && !solid(x - Math.sin(a) * len, 2, z - Math.cos(a) * len)) len += 0.5;
    if (len > bestLen) { bestLen = len; best = a; }
  }
  return best;
}

function movePlayer(dt) {
  const on = (...c) => c.some((k) => keys.has(k));
  let f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
  let s = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
  if (flattened()) f = s = 0;
  const len = Math.hypot(f, s);
  if (len) { f /= len; s /= len; }

  const sprint = len > 0 && on('ShiftLeft', 'ShiftRight') && !me.tired;
  me.stamina = Math.max(0, Math.min(1, me.stamina + (sprint ? -dt / 6 : dt / 5)));
  if (me.stamina === 0) me.tired = true;
  else if (me.stamina > 0.3) me.tired = false;

  const v = (sprint ? SPRINT : WALK) * (scoped() ? 0.5 : 1) * (purse.boots ? BOOTS.speed : 1), sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
  me.speed = { vx: (-sin * f + cos * s) * v, vz: (-cos * f - sin * s) * v };
  walk(me, { ...me.speed, jump: on('Space') && !flattened() ? (purse.boots ? BOOTS.jump : JUMP) : 0 }, dt);
}

// ---------- Boucle ----------
let last = performance.now(), lastSend = 0;
renderer.setAnimationLoop((now) => {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  const k = 1 - Math.exp(-14 * dt);
  updateDolls(dt);
  destruction.update(dt);
  updateFlat(dt);
  updateScope();

  if (joined) {
    if (me.alive && !raid && !destruction.watching) {
      if (flying) flyHeli(dt); else if (driving) driveCar(dt); else if (!thrown()) movePlayer(dt);
      if (now - lastSend > 50) {
        lastSend = now;
        if (flying) sendFly(); else if (driving) sendDrive(); else sendMove();
      }
    }
    if (revenge) updateRevenge(now, dt);
    else if (raid) updateRaid(now);
    else if (flying) chaseCamera(flying, 4, 13);
    else if (driving) chaseCamera(driving, 2.6, 7);
    else if (thrown()) chaseCamera(me, 1.8, 5.5);
    else if (flattened()) chaseCamera(me, 1.8, 4);
    else {
      camera.position.set(me.x, me.y + EYE, me.z);
      camera.rotation.set(me.pitch, me.yaw, 0);
    }
    if (me.alive && !raid && !destruction.watching) { if (flying) fireGun(now); else fire(now); }
    kick *= Math.exp(-12 * dt);
    if (weapon) {
      const sway = me.grounded && keys.size ? Math.sin(now / 90) * 0.008 : 0;
      const view = viewModels[weapon];
      view.visible = !thrown() && !flattened() && !scoped() && !destruction.watching;
      if (WEAPONS[weapon].melee) { // grand coup de la droite vers la gauche
        swing = Math.min(1, swing + dt / 0.4);
        const hit = Math.sin(Math.PI * Math.sqrt(swing));
        view.position.set(0.3 - 0.42 * hit, -0.2 + sway + 0.1 * hit, -0.5 - 0.14 * hit);
        view.rotation.set(-0.15 - 0.7 * hit, -0.3 + 0.5 * hit, -0.12 + 1.1 * hit);
      } else {
        view.position.set(0.22, -0.19 + sway, -0.5 + kick * 0.09);
        view.rotation.x = kick * 0.18;
      }
    }
  } else { // vue tournante derrière le menu
    const a = now / 16000;
    camera.position.set(SIZE_X / 2 + Math.cos(a) * 62, 32, SIZE_Z / 2 + Math.sin(a) * 62);
    camera.lookAt(SIZE_X / 2, 6, SIZE_Z / 2);
  }

  let nearest = Infinity;
  for (const b of bots.values()) {
    b.animate?.(now);
    if (b.tx === null) continue;
    const p = b.sprite.position;
    const y = b.ty + b.sprite.scale.y / 2;
    const dead = b.hp <= 0;
    b.audio.setVolume(dead ? 0 : 1);
    b.sprite.visible = b.loaded && !dead;
    b.bar.group.visible = !dead && b.hp < BOT_HP;
    if (dead) continue;
    if (b.fresh !== false && b.loaded) { b.fresh = false; p.set(b.tx, y, b.tz); }
    b.flash = Math.max(0, b.flash - dt * 6);
    b.sprite.material.color.setRGB(1, 1 - b.flash * 0.7, 1 - b.flash * 0.7);
    b.bar.group.position.set(p.x, p.y + b.sprite.scale.y / 2 + 0.3, p.z);
    p.x += (b.tx - p.x) * k;
    p.y += (y - p.y) * k;
    p.z += (b.tz - p.z) * k;
    nearest = Math.min(nearest, Math.hypot(p.x - me.x, (b.ty - me.y) * 2, p.z - me.z));
  }
  nearest = Math.min(nearest, updateHunters(now, k));
  updateAlert(now);
  updatePlane(now);
  updateDrops(now, k);
  for (const mesh of grenades.values()) {
    mesh.position.lerp(mesh.userData.to, 1 - Math.exp(-25 * dt));
    if (mesh.userData.rocket) effects.smoke(mesh.position);
    if (mesh.userData.missile) effects.smoke(mesh.position, 4);
    if (mesh.userData.spin) { mesh.rotation.x += 9 * dt; mesh.rotation.y += 4 * dt; }
  }
  kebab.update(now);
  vendor.update(dt);
  updateCars(dt, k);
  updatePrompt();
  updateHeli(now, dt, k);
  pickups.update(now);
  const glow = 0.35 + 0.65 * Math.max(0, Math.sin(now / 350));
  for (const m of padLights) m.color.setRGB(glow, glow * 0.12, glow * 0.08);
  effects.update(dt);
  sounds.update();
  const seated = new Set([...cars.values()].map((c) => c.driver));
  for (const [id, o] of others) {
    if (o.tx === undefined) continue;
    const pilot = heli.pilot === id, inside = pilot || seated.has(id); // à bord, on ne garde ici que le pseudo
    for (const part of o.group.children) if (part !== o.bar.group) part.visible = part === o.tag || !(inside || dolls.has(id));
    o.swing = Math.min(1, (o.swing ?? 1) + dt / 0.4);
    const hit = Math.sin(Math.PI * Math.sqrt(o.swing));
    o.hand.rotation.set(-1.3 * hit, 0.8 * hit, 0);
    o.hand.position.set(0.42 - 0.3 * hit, 1.05 + 0.15 * hit, -0.35 - 0.35 * hit);
    const flat = o.alive === 3;
    squash(o.body, flat, dt);
    if (flat) o.hand.visible = false;
    o.tag.position.y = pilot ? 3.1 : flat ? 0.8 : 2.15;
    o.bar.group.position.y = flat ? 0.6 : 1.95;
    const p = o.group.position;
    if (o.fresh) { p.set(o.tx, o.ty, o.tz); o.fresh = false; }
    if (!dolls.has(id)) { p.x += (o.tx - p.x) * k; p.y += (o.ty - p.y) * k; p.z += (o.tz - p.z) * k; }
    o.group.rotation.y = o.yaw;
  }

  $('danger').style.opacity = joined && me.alive && !raid && !god ? Math.max(0, Math.min(0.8, 1 - nearest / 16)) : 0;
  $('stamina').firstElementChild.style.transform = `scaleX(${me.stamina})`;
  $('stamina').style.opacity = me.tired ? 0.5 : 1;
  shakeCamera(dt);
  destruction.film(now);
  renderer.render(scene, camera);
});

connect();
