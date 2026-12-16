import { createServer } from 'node:http';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { WebSocketServer } from 'ws';
import { SIZE_X, SIZE_Z, center, heightAt, solid } from './public/map.js';
import { BOT_HP, EYE, ORDER, PICKUPS, PLAYER_HP, WEAPONS } from './public/weapons.js';
import { HELI, HOME, exitSpot, heliFloor, hitboxes, muzzle, seat } from './public/heli.js';
import { farSpawn, moveBot } from './bots.js';
import { blastDamage, castShot, createGrenade, createTomato, direction, stepGrenade, stepTomato } from './combat.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_CODE = process.env.ADMIN_CODE || '';
const PORT = process.env.PORT || 3000;
// Imports temporaires : effacés en fin de partie et à chaque démarrage.
const FILES = path.join(os.tmpdir(), `nextbot-run-${PORT}`);

const MAX_BOTS = 12;
const MAX_PLAYERS = 30;
const EMPTY_MS = 30000; // délai sans personne avant d'effacer les imports (permet de recharger la page)
const TICK = 50; // ms
const CATCH_DIST = 1.6;
const CATCH_HEIGHT = 3; // écart de hauteur maximal : pas d'attrapage à travers un plancher
const RESPAWN_MS = 3000;
const SAFE_MS = 3000;
const BOT_RESPAWN_MS = 15000;
const REVENGE_MS = 5000; // tué par un joueur : temps passé à lui lancer des tomates
const TOMATO_MS = 500;
const PICKUP_MS = 15000; // délai avant qu'une arme ou un medkit ramassé réapparaisse
const REWIND_MS = 400; // compensation maximale du décalage réseau pour les tirs

fs.rmSync(FILES, { recursive: true, force: true });
fs.mkdirSync(FILES, { recursive: true });

// ---------- Nextbots importés ----------
const DEFAULT_BOT = { id: 'default', name: 'Bob', speed: 8.5, image: null, sound: null };
let custom = [];
const roster = () => (custom.length ? custom : [DEFAULT_BOT]);

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const SOUND_EXT = new Set(['.mp3', '.wav', '.ogg', '.m4a']);

const upload = multer({
  storage: multer.diskStorage({
    destination: FILES,
    filename: (req, file, cb) => cb(null, randomUUID() + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 2, fields: 5, fieldSize: 1000 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (file.fieldname === 'image' && !IMAGE_EXT.has(ext)) return cb(new Error('Image : utilise un fichier PNG, JPG, WEBP ou GIF.'));
    if (file.fieldname === 'sound' && !SOUND_EXT.has(ext)) return cb(new Error('Son : utilise un fichier MP3, WAV, OGG ou M4A.'));
    cb(null, true);
  },
});

const hash = (s) => createHash('sha256').update(s).digest();
function needCode(req, res, next) {
  if (!ADMIN_CODE) return next();
  let given = '';
  try { given = decodeURIComponent(req.get('x-admin-code') || ''); } catch {}
  if (timingSafeEqual(hash(given), hash(ADMIN_CODE))) return next();
  res.status(403).json({ error: 'Code d’accès incorrect.' });
}

const unlink = (name) => name && fs.rmSync(path.join(FILES, path.basename(name)), { force: true });

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });
app.get('/health', (req, res) => res.send('ok'));
app.use(express.static(path.join(ROOT, 'public')));
app.use('/sound', express.static(path.join(ROOT, 'assets/sound')));
app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules/three/build')));
app.use('/vendor/addons', express.static(path.join(ROOT, 'node_modules/three/examples/jsm')));
app.use('/3d', express.static(path.join(ROOT, 'assets/3d')));
app.get('/vendor/omggif.js', (req, res) => res.sendFile(path.join(ROOT, 'node_modules/omggif/omggif.js')));
app.use('/files', express.static(FILES, { cacheControl: false, setHeaders: (res) => res.set('Cache-Control', 'no-store') }));

app.post('/api/bots', needCode, upload.fields([{ name: 'image', maxCount: 1 }, { name: 'sound', maxCount: 1 }]), (req, res) => {
  const image = req.files?.image?.[0]?.filename ?? null;
  const sound = req.files?.sound?.[0]?.filename ?? null;
  const name = String(req.body.name ?? '').trim().slice(0, 24);
  const error = !name ? 'Donne un nom au nextbot.'
    : !image ? 'Choisis une image.'
    : custom.length >= MAX_BOTS ? `Maximum ${MAX_BOTS} nextbots : supprimes-en un d’abord.` : null;
  if (error) {
    unlink(image); unlink(sound);
    return res.status(400).json({ error });
  }
  const speed = Math.min(14, Math.max(4, Number(req.body.speed) || 8.5));
  custom.push({ id: randomUUID(), name, speed, image, sound });
  syncBots();
  res.status(201).json({ ok: true });
});

app.delete('/api/bots/:id', needCode, (req, res) => {
  const bot = custom.find((b) => b.id === req.params.id);
  if (!bot) return res.status(404).json({ error: 'Ce nextbot n’existe plus.' });
  custom = custom.filter((b) => b !== bot);
  unlink(bot.image); unlink(bot.sound);
  syncBots();
  res.json({ ok: true });
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop lourd (10 Mo maximum).' : err.message;
  res.status(400).json({ error: msg });
});

// ---------- Partie ----------
const server = createServer(app);
const wss = new WebSocketServer({ server, maxPayload: 2048 });
const players = new Map(); // ws -> joueur
let bots = [];
let grenades = [];
let tomatoes = [];
const heli = { pilot: null, deadUntil: 0, nextShot: 0 };
const resetHeli = () => Object.assign(heli, HOME, { pitch: 0, roll: 0, vy: 0, hp: HELI.hp, deadUntil: 0, pilot: null, emptySince: 0 });
resetHeli();
let history = []; // positions récentes, pour juger un tir sur ce que le tireur voyait
const pickups = PICKUPS.map(([type, cx, cz]) => ({ type, x: center(cx), y: heightAt(cx, cz), z: center(cz), readyAt: 0 }));
let nextId = 1;

const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const ws of wss.clients) if (ws.readyState === 1) ws.send(data);
}

// Empreinte des fichiers du jeu : une page ouverte avant une mise à jour se recharge en se reconnectant.
const VERSION = fs.readdirSync(path.join(ROOT, 'public')).sort()
  .reduce((h, f) => h.update(fs.readFileSync(path.join(ROOT, 'public', f))), createHash('sha256')).digest('hex').slice(0, 12);

const botsMsg = () => ({ type: 'bots', bots: roster(), custom: custom.length > 0, locked: !!ADMIN_CODE });
const namesMsg = () => ({ type: 'players', players: [...players.values()].map((p) => ({ id: p.id, name: p.name })) });

function syncBots() {
  bots = roster().map((def) => bots.find((b) => b.id === def.id)
    ?? { id: def.id, name: def.name, speed: def.speed, goal: null, hp: BOT_HP, deadUntil: 0, ...farSpawn([...players.values()]) });
  broadcast(botsMsg());
}

function spawn(ws, p) {
  const now = Date.now();
  leaveHeli(p);
  Object.assign(p, farSpawn(bots.filter((b) => !b.deadUntil)), {
    alive: true, killer: null, since: now, safeUntil: now + SAFE_MS, hp: PLAYER_HP, weapon: null, nextShot: 0,
    ammo: Object.fromEntries(ORDER.map((w) => [w, 0])),
  });
  send(ws, { type: 'spawn', x: p.x, y: p.y, z: p.z });
}

// ---------- Combat ----------
const playerBody = (p, at = p) => ({ x: at.x, y: at.y, z: at.z, r: 0.5, h: 1.8, player: p });
const botBody = (b, at = b) => ({ x: at.x, y: at.y, z: at.z, r: 1.3, h: 4, bot: b });
const canCatch = (p, now) => p.alive && now > p.safeUntil;
const canHurt = (p, now) => canCatch(p, now) && heli.pilot !== p; // le pilote est protégé par son hélico

// Cibles possibles, éventuellement à leurs positions d'un instant passé.
function bodies(now, snap = null) {
  const list = [];
  for (const p of players.values()) {
    const at = snap ? snap.p.get(p) : p;
    if (at && canHurt(p, now)) list.push(playerBody(p, at));
  }
  for (const b of bots) {
    const at = snap ? snap.b.get(b) : b;
    if (at && !b.deadUntil) list.push(botBody(b, at));
  }
  if (!heli.deadUntil) list.push(...hitboxes(snap?.h ?? heli));
  return list;
}

function killPlayer(p, now, msg, killer = null) {
  p.alive = false;
  leaveHeli(p);
  p.killer = killer;
  p.nextTomato = 0;
  p.respawnAt = now + (killer ? REVENGE_MS : RESPAWN_MS);
  send(p.ws, { ...msg, time: now - p.since, wait: p.respawnAt - now });
}

// Inflige des dégâts ; by = joueur responsable.
function hurt(target, damage, by, now) {
  if (damage <= 0) return;
  if (target.heli) return hurtHeli(damage, by, now);
  const { player, bot } = target;
  let killed = false;
  if (player) {
    if (!player.alive) return;
    player.hp -= damage;
    killed = player.hp <= 0;
    send(player.ws, { type: 'hurt' });
    if (killed) {
      player.hp = 0;
      if (player === by) killPlayer(player, now, { type: 'killed', by: null });
      else killPlayer(player, now, { type: 'killed', by: by.name, byId: by.id }, by);
    }
  } else {
    if (bot.deadUntil) return;
    bot.hp -= damage;
    killed = bot.hp <= 0;
    if (killed) bot.deadUntil = now + BOT_RESPAWN_MS;
  }
  if (player === by) return;
  if (killed) {
    by.kills++;
    broadcast({ type: 'kill', by: by.name, who: (player ?? bot).name, bot: !!bot });
  }
  send(by.ws, { type: 'hit', killed });
}

// Dégâts autour d'une explosion. L'hélico a plusieurs zones : seule la plus touchée compte.
function explode(at, { radius, damage }, targets, by, now) {
  let heliDamage = 0;
  for (const c of targets) {
    const d = blastDamage(at, c, radius, damage);
    if (c.heli) heliDamage = Math.max(heliDamage, d); else hurt(c, d, by, now);
  }
  if (heliDamage) hurtHeli(heliDamage, by, now);
}

// ---------- Hélicoptère ----------
function leaveHeli(p) {
  if (heli.pilot !== p) return;
  heli.pilot = null;
  heli.vy = 0;
  heli.emptySince = Date.now();
}

function hurtHeli(damage, by, now) {
  if (heli.deadUntil) return;
  const { pilot } = heli;
  heli.hp = Math.max(0, heli.hp - damage);
  if (pilot) send(pilot.ws, { type: 'hurt' });
  if (by !== pilot) send(by.ws, { type: 'hit', killed: !heli.hp });
  if (heli.hp) return;
  heli.deadUntil = now + HELI.respawn;
  heli.pilot = null;
  broadcast({ type: 'boom', x: round(heli.x), y: round(heli.y + 1.2), z: round(heli.z) });
  broadcast({ type: 'crash', by: by.name });
  if (pilot?.alive) hurt(playerBody(pilot), PLAYER_HP, by, now);
  const at = { x: heli.x, y: heli.y + 1.2, z: heli.z };
  explode(at, HELI.blast, bodies(now), by, now);
}

// Monter ou descendre.
function board(p) {
  if (heli.pilot === p) {
    const to = exitSpot(heli);
    if (!to) return send(p.ws, { type: 'note', text: 'Impossible de descendre ici' });
    leaveHeli(p);
    Object.assign(p, to);
    return send(p.ws, { type: 'pilot', on: false, ...to });
  }
  if (heli.pilot || heli.deadUntil) return;
  if (Math.hypot(p.x - heli.x, p.z - heli.z) > HELI.reach + 0.5 || Math.abs(p.y - heli.y) > 2.5) return;
  heli.pilot = p;
  p.weapon = null;
  const { x, y, z, yaw } = heli;
  send(p.ws, { type: 'pilot', on: true, x, y, z, yaw });
}

function fly(m) {
  if (![m.x, m.y, m.z, m.yaw, m.pitch, m.roll].every(Number.isFinite)) return;
  heli.x = Math.min(SIZE_X, Math.max(0, m.x));
  heli.y = Math.min(HELI.ceiling, Math.max(0, m.y));
  heli.z = Math.min(SIZE_Z, Math.max(0, m.z));
  Object.assign(heli, { yaw: m.yaw, pitch: m.pitch, roll: m.roll });
  Object.assign(heli.pilot, seat(heli), { yaw: m.yaw });
}

// Mitrailleuse : la balle suit le viseur, donc part de la caméra placée derrière l'hélico.
function shootGun(p, m) {
  const now = Date.now(), { damage, cooldown, spread } = HELI.gun;
  if (![m.x, m.y, m.z, m.yaw, m.pitch, m.t].every(Number.isFinite) || now < heli.nextShot - 150) return;
  const back = Math.hypot(m.x - heli.x, m.y - heli.y, m.z - heli.z);
  if (back > 20) return;
  heli.nextShot = Math.max(heli.nextShot, now - 150) + cooldown;
  p.safeUntil = 0;
  const d = direction(m.yaw, m.pitch, spread), skip = Math.max(0, back - 2);
  const from = { x: m.x + d.x * skip, y: m.y + d.y * skip, z: m.z + d.z * skip };
  const { hit, end } = castShot(from, d, bodies(now, snapAt(m.t, now)).filter((c) => !c.heli));
  if (hit) hurt(hit, damage, p, now);
  const nose = muzzle(heli);
  broadcast({ type: 'shot', id: p.id, weapon: 'gun', from: [round(nose.x), round(nose.y), round(nose.z)], ends: [[round(end.x), round(end.y), round(end.z)]] });
}

function updateHeli(dt, now) {
  if (heli.deadUntil) { if (now > heli.deadUntil) resetHeli(); return; }
  if (heli.pilot) return;
  // Sans pilote, il retombe.
  const floor = heliFloor(heli.x, heli.z, heli.y + 0.1);
  heli.vy -= 12 * dt;
  heli.y = Math.max(floor, heli.y + heli.vy * dt);
  if (heli.y === floor) { heli.vy = 0; heli.pitch = heli.roll = 0; }
  const away = Math.hypot(heli.x - HOME.x, heli.z - HOME.z) > 4 || Math.abs(heli.y - HOME.y) > 1;
  if (away && now - heli.emptySince > HELI.idle) {
    const { hp } = heli;
    resetHeli();
    heli.hp = hp;
  }
}

// Positions au moment où le tireur a vu la scène.
function snapAt(time, now) {
  const t = Math.max(time, now - REWIND_MS);
  return history.reduce((a, b) => (!a || Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), null);
}

function shoot(p, m) {
  const now = Date.now();
  if (!Object.hasOwn(WEAPONS, m.weapon) || ![m.yaw, m.pitch, m.t].every(Number.isFinite)) return;
  const w = WEAPONS[m.weapon];
  if (p.ammo[m.weapon] <= 0) return send(p.ws, { type: 'ammo', ammo: p.ammo });
  // Petite tolérance : les messages n'arrivent jamais à intervalle parfait.
  if (now < p.nextShot - 150) return;
  p.nextShot = Math.max(p.nextShot, now - 150) + w.cooldown;
  p.ammo[m.weapon]--;
  p.weapon = m.weapon;
  p.safeUntil = 0; // tirer met fin à la protection de départ

  const from = { x: p.x, y: p.y + EYE, z: p.z };
  const ends = [];
  if (m.weapon === 'launcher') {
    grenades.push({ ...createGrenade(from, direction(m.yaw, m.pitch)), id: nextId++, by: p });
  } else {
    const targets = bodies(now, snapAt(m.t, now)).filter((c) => c.player !== p);
    const damage = new Map();
    for (let i = 0; i < w.pellets; i++) {
      const { hit, end } = castShot(from, direction(m.yaw, m.pitch, w.spread), targets);
      ends.push([round(end.x), round(end.y), round(end.z)]);
      if (hit) damage.set(hit, (damage.get(hit) ?? 0) + w.damage);
    }
    for (const [c, d] of damage) hurt(c, d, p, now);
  }
  broadcast({ type: 'shot', id: p.id, weapon: m.weapon, from: [round(from.x), round(from.y), round(from.z)], ends });
}

function updateGrenades(dt, now) {
  grenades = grenades.filter((g) => {
    const targets = bodies(now);
    if (!stepGrenade(g, dt, targets.filter((c) => c.player !== g.by || g.age > 0.4))) return true;
    broadcast({ type: 'boom', x: round(g.x), y: round(g.y), z: round(g.z) });
    explode(g, WEAPONS.launcher, targets, g.by, now);
    return false;
  });
}

// Un mort lance une tomate sur son tueur, depuis la caméra qui le suit.
function throwTomato(p, m) {
  const now = Date.now(), k = p.killer;
  if (!k?.alive || now < p.nextTomato || ![m.x, m.y, m.z, m.yaw, m.pitch].every(Number.isFinite)) return;
  if (Math.hypot(m.x - k.x, m.y - k.y, m.z - k.z) > 8 || solid(m.x, m.y, m.z)) return;
  p.nextTomato = now + TOMATO_MS * 0.8;
  tomatoes.push({ ...createTomato(m, direction(m.yaw, m.pitch)), id: nextId++, by: p, target: k });
}

function updateTomatoes(dt) {
  tomatoes = tomatoes.filter((t) => {
    const hit = stepTomato(t, dt, t.target.alive ? t.target : null);
    if (!hit) return true;
    broadcast({ type: 'splat', x: round(t.x), y: round(t.y), z: round(t.z), by: t.by.id, on: hit.body ? t.target.id : null, eyes: hit.eyes });
    return false;
  });
}

function updatePickups(p, now) {
  for (const k of pickups) {
    const medkit = k.type === 'medkit';
    const full = medkit ? p.hp >= PLAYER_HP : p.ammo[k.type] >= WEAPONS[k.type].max;
    if (now < k.readyAt || full) continue;
    if (Math.hypot(p.x - k.x, p.z - k.z) > 1.4 || Math.abs(p.y - k.y) > 1) continue;
    k.readyAt = now + PICKUP_MS;
    if (medkit) {
      p.hp = PLAYER_HP;
      send(p.ws, { type: 'heal' });
      continue;
    }
    p.ammo[k.type] = WEAPONS[k.type].max;
    send(p.ws, { type: 'ammo', ammo: p.ammo, got: k.type });
  }
}

const round = (v) => Math.round(v * 100) / 100;

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('error', () => {});
  send(ws, { type: 'hello', version: VERSION });
  send(ws, botsMsg());
  send(ws, namesMsg());

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const p = players.get(ws);
    if (m?.type === 'join' && !p) {
      if (players.size >= MAX_PLAYERS) return send(ws, { type: 'full' });
      const np = { id: nextId++, name: String(m.name ?? '').trim().slice(0, 16) || 'Joueur', yaw: 0, best: 0, kills: 0, ws };
      players.set(ws, np);
      send(ws, { type: 'welcome', id: np.id });
      spawn(ws, np);
      broadcast(namesMsg());
    } else if (m?.type === 'board' && p?.alive) {
      board(p);
    } else if (p && heli.pilot === p) { // aux commandes : ni marche, ni arme à la main
      if (m?.type === 'fly') fly(m);
      else if (m?.type === 'gun') shootGun(p, m);
    } else if (m?.type === 'move' && p?.alive) {
      if (![m.x, m.y, m.z, m.yaw].every(Number.isFinite)) return;
      p.x = Math.min(SIZE_X, Math.max(0, m.x));
      p.y = Math.min(40, Math.max(0, m.y));
      p.z = Math.min(SIZE_Z, Math.max(0, m.z));
      p.yaw = m.yaw;
      p.weapon = ORDER.includes(m.weapon) && p.ammo[m.weapon] > 0 ? m.weapon : null;
    } else if (m?.type === 'shoot' && p?.alive) {
      shoot(p, m);
    } else if (m?.type === 'tomato' && p && !p.alive) {
      throwTomato(p, m);
    }
  });

  ws.on('close', () => {
    const p = players.get(ws);
    if (!p) return;
    leaveHeli(p);
    players.delete(ws);
    broadcast(namesMsg());
  });
});

let last = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!players.size) { grenades = []; tomatoes = []; history = []; resetHeli(); return; }

  for (const b of bots) {
    if (b.deadUntil && now > b.deadUntil) {
      Object.assign(b, farSpawn([...players.values()]), { hp: BOT_HP, deadUntil: 0, goal: null, wait: 0 });
    }
  }
  const prey = [...players.values()].filter((p) => canCatch(p, now));
  const living = bots.filter((b) => !b.deadUntil);
  for (const b of living) moveBot(b, prey, living, dt);
  updateGrenades(dt, now);
  updateTomatoes(dt);
  updateHeli(dt, now);

  for (const [ws, p] of players) {
    if (p.alive) {
      p.best = Math.max(p.best, now - p.since);
      const flying = heli.pilot === p;
      if (!flying) updatePickups(p, now);
      const hit = prey.includes(p) && bots.find((b) => !b.deadUntil && Math.hypot(b.x - p.x, b.z - p.z) < (flying ? 2.6 : CATCH_DIST) && Math.abs(b.y - p.y) < CATCH_HEIGHT);
      if (hit) killPlayer(p, now, { type: 'caught', bot: hit.id });
    } else if (now >= p.respawnAt) {
      spawn(ws, p);
    }
  }

  history = history.filter((h) => now - h.t < REWIND_MS + TICK);
  history.push({
    t: now,
    p: new Map([...players.values()].filter((p) => p.alive).map((p) => [p, { x: p.x, y: p.y, z: p.z }])),
    h: { x: heli.x, y: heli.y, z: heli.z, yaw: heli.yaw },
    b: new Map(bots.filter((b) => !b.deadUntil).map((b) => [b, { x: b.x, y: b.y, z: b.z }])),
  });

  const r = round;
  broadcast({
    type: 'state',
    t: now,
    p: [...players.values()].map((p) => [p.id, r(p.x), r(p.y), r(p.z), r(p.yaw), p.alive ? 1 : 0, p.alive ? now - p.since : 0, p.best,
      p.hp, p.kills, ORDER.indexOf(p.weapon)]),
    b: bots.map((b) => [b.id, r(b.x), r(b.y), r(b.z), b.deadUntil ? 0 : b.hp]),
    g: [...grenades, ...tomatoes].map((g) => [g.id, r(g.x), r(g.y), r(g.z), tomatoes.includes(g) ? 1 : 0]),
    h: [r(heli.x), r(heli.y), r(heli.z), r(heli.yaw), r(heli.pitch), r(heli.roll), heli.deadUntil ? 0 : heli.hp, heli.pilot?.id ?? 0],
    k: pickups.map((k) => (now >= k.readyAt ? 1 : 0)),
  });
}, TICK);

// Fin de partie : plus personne sur le site, on efface les images et les sons importés.
let emptySince = Date.now();
setInterval(() => {
  if (wss.clients.size) emptySince = 0;
  else if (!emptySince) emptySince = Date.now();
  else if (custom.length && Date.now() - emptySince > EMPTY_MS) {
    for (const b of custom) { unlink(b.image); unlink(b.sound); }
    custom = [];
    syncBots();
  }
}, 1000);

// Coupe les connexions mortes.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

syncBots();
server.listen(PORT, () => console.log(`Jeu lancé : http://localhost:${PORT}`));
