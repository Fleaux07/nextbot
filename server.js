import { createServer } from 'node:http';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { WebSocketServer } from 'ws';
import { BREAKABLE, SIZE_X, SIZE_Z, WALL_H, cellDistance, center, evict, floating, floorAt, razed, heightAt, PIECES, piecesNear, solid, wallsNear } from './public/map.js';
import { BOT_HP, EYE, ORDER, PICKUPS, PLAYER_HP, WEAPONS } from './public/weapons.js';
import { HELI, HOME, exitSpot, heliFloor, hitboxes, muzzle, seat } from './public/heli.js';
import { CAR, PARKING, VENDOR, carBoxes, carSeat, nudge, runsOver, stepCar } from './public/car.js';
import { BOOTS, CAR_PRICE, NUKE_PRICE, RAID_PRICE } from './public/shop.js';
import { HUNT, NUKE, PLANE, RAID } from './public/events.js';
import { THROW } from './public/body.js';
import { closeWall, dropSpot, farSpawn, moveBot, nearSpawn, openWall, raiseBuildings, razeMap, replan, setPieces } from './bots.js';
import { blastPush, createMissile, createRocket, stepRocket, blastDamage, castShot, createGrenade, createTomato, direction, meleeHit, stepGrenade, stepTomato } from './combat.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// Réglages privés : fichier .env en local (jamais envoyé sur GitHub), variables d'environnement sur Render.
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* pas de fichier .env */ }
const CONSOLE_PASSWORD = (process.env.CONSOLE_PASSWORD || '').trim(); // vide : console admin désactivée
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
const CHAT_MAX = 120; // longueur d'un message, comme dans index.html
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
app.use('/images', express.static(path.join(ROOT, 'assets/images')));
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
let hunters = []; // amongus : des bots qui ne poursuivent que leur cible (target)
let nuke = null; // { by, at } : compte à rebours en cours
let scene = null; // cinématique de la nuke : { by, impact, end }, la partie est en pause
let raiseAt = 0; // heure à laquelle les bâtiments rasés se relèvent
let drops = []; // snipers largués : { id, x, y, z }
let plane = null; // { x, z, at } : prochain largage, une fois l'avion parti
let nextPlane = 0;
let grenades = [];
let rockets = [];
const ruins = new Map(); // mur détruit (numéro de case) -> heure de reconstruction
let tomatoes = [];
const holes = new Map(); // morceau d'immeuble détruit -> heure de réparation
let replanAt = 0; // prochain recalcul du chemin des bots, après un changement de l'immeuble
const heli = { pilot: null, deadUntil: 0, nextShot: 0 };
const resetHeli = () => Object.assign(heli, HOME, { pitch: 0, roll: 0, vy: 0, hp: HELI.hp, deadUntil: 0, pilot: null, emptySince: 0 });
resetHeli();
let cars = []; // { id, owner, driver, x, y, z, yaw, v, steer, vy, px, pz, hp, emptySince }
let history = []; // positions récentes, pour juger un tir sur ce que le tireur voyait
const pickups = PICKUPS.map(([type, cx, cz]) => ({ type, cx, cz, x: center(cx), z: center(cz), readyAt: 0 }));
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
  leaveVehicle(p);
  Object.assign(p, farSpawn([...bots, ...hunters].filter((b) => !b.deadUntil)), {
    hunted: false, raid: null,
    alive: true, killer: null, since: now, safeUntil: now + SAFE_MS, hp: PLAYER_HP, weapon: null, nextShot: 0,
    ammo: Object.fromEntries(ORDER.map((w) => [w, WEAPONS[w].melee ? 1 : 0])), downAt: 0, down: false, flatUntil: 0,
  });
  send(ws, { type: 'spawn', x: p.x, y: p.y, z: p.z });
}

// ---------- Combat ----------
const playerBody = (p, at = p) => ({ x: at.x, y: at.y, z: at.z, r: 0.5, h: isFlat(p, Date.now()) ? 0.4 : 1.8, player: p });
const botBody = (b, at = b) => ({ x: at.x, y: at.y, z: at.z, r: b.target ? 1 : 1.3, h: b.target ? 3 : 4, bot: b });
// p.god : commande godmod, invisible pour les bots et invincible
const canCatch = (p, now) => p.alive && !p.god && !p.raid && now > p.safeUntil; // p.raid : dans le ciel, hors d'atteinte
const canHurt = (p, now) => canCatch(p, now) && heli.pilot !== p; // le pilote est protégé par son hélico

// Cibles possibles, éventuellement à leurs positions d'un instant passé.
function bodies(now, snap = null) {
  const list = [];
  for (const p of players.values()) {
    const at = snap ? snap.p.get(p) : p;
    if (at && canHurt(p, now)) list.push(playerBody(p, at));
  }
  for (const b of [...bots, ...hunters]) {
    const at = snap ? snap.b.get(b) : b;
    if (at && !b.deadUntil) list.push(botBody(b, at));
  }
  for (const c of cars) {
    const at = snap ? snap.c.get(c) : c;
    if (at) list.push(...carBoxes(at).map((b) => ({ ...b, car: c })));
  }
  if (!heli.deadUntil) list.push(...hitboxes(snap?.h ?? heli));
  return list;
}

function killPlayer(p, now, msg, killer = null) {
  p.alive = false;
  leaveVehicle(p);
  p.killer = killer;
  p.nextTomato = 0;
  p.respawnAt = now + (killer ? REVENGE_MS : RESPAWN_MS);
  send(p.ws, { ...msg, time: now - p.since, wait: p.respawnAt - now });
}

// Inflige des dégâts ; by = joueur responsable.
function hurt(target, damage, by, now) {
  if (damage <= 0) return;
  if (target.heli) return hurtHeli(damage, by, now);
  if (target.car) return hurtCar(target.car, damage, by, now);
  const { player, bot } = target;
  let killed = false;
  if (player) {
    if (!player.alive || player.god) return;
    player.hp -= damage;
    killed = player.hp <= 0;
    send(player.ws, { type: 'hurt' });
    if (killed) {
      player.hp = 0;
      if (player === by) killPlayer(player, now, { type: 'killed', by: null });
      else if (by.raid) killPlayer(player, now, { type: 'killed', by: by.name, raid: true }); // tueur dans le ciel : pas de tomates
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
    by.coins++; // une gemme par kill
    sendPurse(by);
    broadcast({ type: 'kill', by: by.name, who: (player ?? bot).name, bot: !!bot });
  }
  send(by.ws, { type: 'hit', killed });
}

const sendPurse = (p) => send(p.ws, { type: 'purse', coins: p.coins, boots: p.boots });

// size : taille à l'écran, sans effet sur les dégâts.
const boom = (at, size) => broadcast({ type: 'boom', x: round(at.x), y: round(at.y), z: round(at.z), size });

// Dégâts autour d'une explosion. Les véhicules ont plusieurs zones : seule la plus touchée compte.
// lethal : dégâts entiers dans tout le rayon.
function explode(at, { radius, damage, self = Infinity, lethal = false }, targets, by, now) {
  const vehicles = new Map(); // hélico ou voiture -> [zone, dégâts]
  for (const c of targets) {
    let d = blastDamage(at, c, radius, damage);
    if (lethal && d > 0) d = damage;
    const key = c.car ?? (c.heli && heli);
    if (!key) hurt(c, c.player === by ? Math.min(d, self) : d, by, now);
    else if (d > (vehicles.get(key)?.[1] ?? 0)) vehicles.set(key, [c, d]);
  }
  for (const [c, d] of vehicles.values()) hurt(c, d, by, now);
}

// ---------- Banana car ----------
const carOf = (p) => cars.find((c) => c.driver === p);

function leaveVehicle(p) {
  leaveHeli(p);
  const car = carOf(p);
  if (!car) return;
  car.driver = null;
  car.v = 0;
  car.emptySince = Date.now();
}

function drive(p, car) {
  car.driver = p;
  car.vy = car.px = car.pz = 0;
  p.weapon = null;
  Object.assign(p, carSeat(car), { yaw: car.yaw });
  const { id, x, y, z, yaw } = car;
  send(p.ws, { type: 'drive', on: true, id, x, y, z, yaw });
}

const atVendor = (p) => Math.hypot(p.x - VENDOR.x, p.z - VENDOR.z) < VENDOR.reach + 1 && Math.abs(p.y - VENDOR.y) < 2;

const gems = (n) => `${n} gemme${n > 1 ? 's' : ''}`;

// Bottes boostées, gardées jusqu'au départ du joueur.
function buyBoots(p) {
  if (!atVendor(p) || heli.pilot === p || carOf(p)) return;
  if (p.boots) return send(p.ws, { type: 'note', text: 'Tu as déjà tes bottes boostées' });
  if (p.coins < BOOTS.price) return send(p.ws, { type: 'note', text: `Il te manque ${gems(BOOTS.price - p.coins)} pour les bottes` });
  p.coins -= BOOTS.price;
  p.boots = true;
  sendPurse(p);
  send(p.ws, { type: 'note', text: 'Bottes boostées aux pieds : saute !' });
}

function hurtCar(car, damage, by, now) {
  if (!cars.includes(car) || car.driver?.god) return;
  const { driver } = car;
  car.hp = Math.max(0, car.hp - damage);
  if (driver) send(driver.ws, { type: 'hurt' });
  if (by !== driver) send(by.ws, { type: 'hit', killed: !car.hp });
  if (car.hp) return;
  cars = cars.filter((c) => c !== car);
  car.driver = null;
  const at = { x: car.x, y: car.y + 1, z: car.z };
  boom(at, 1.5);
  broadcast({ type: 'wreck', by: by.name });
  if (driver?.alive) hurt(playerBody(driver), PLAYER_HP, by, now);
  explode(at, CAR.blast, bodies(now), by, now);
}

// Transmet l'élan d'un choc : le conducteur l'applique chez lui, une voiture vide glisse ici.
function pushCar(car, px, pz, now) {
  if (car.driver) send(car.driver.ws, { type: 'bump', px, pz }); else nudge(car, px, pz);
  if (Math.hypot(px, pz) < 3 || now < (car.clangAt ?? 0)) return;
  car.clangAt = now + 300;
  broadcast({ type: 'clang', x: round(car.x), y: round(car.y + 0.8), z: round(car.z) });
}
function bumpCar(from, m) {
  const car = cars.find((c) => c.id === m.id && c !== from);
  if (!car || ![m.px, m.pz].every(Number.isFinite) || Math.hypot(m.px, m.pz) > CAR.speed * 1.5) return;
  if (Math.hypot(car.x - from.x, car.z - from.z) < 8) pushCar(car, m.px, m.pz, Date.now());
}

// Le patron du kebab sort une voiture : le joueur se retrouve dehors, au volant.
function orderCar(p) {
  const now = Date.now();
  if (heli.pilot === p || carOf(p)) return;
  if (!atVendor(p)) return;
  if (p.coins < CAR_PRICE) return send(p.ws, { type: 'note', text: `Il te manque ${gems(CAR_PRICE - p.coins)} pour la banana car` });
  // Les voitures restent là où on les laisse. On n'en range que pour faire de la place :
  // celle du joueur, puis les vides les plus anciennes si le parking ou la map est plein.
  let others = cars.filter((c) => c.owner !== p || c.driver), spot;
  const empty = others.filter((c) => !c.driver).sort((a, b) => a.emptySince - b.emptySince);
  const findSpot = () => PARKING.find((s) => others.every((c) => Math.hypot(c.x - s.x, c.z - s.z) > 5.5));
  while ((!(spot = findSpot()) || others.length >= CAR.max) && empty.length) {
    const blocking = empty.findIndex((c) => spot || PARKING.some((s) => Math.hypot(c.x - s.x, c.z - s.z) <= 5.5));
    if (blocking < 0) break;
    const [old] = empty.splice(blocking, 1);
    others = others.filter((c) => c !== old);
  }
  if (!spot || others.length >= CAR.max) return send(p.ws, { type: 'note', text: 'Plus de place devant le kebab, reviens plus tard' });
  cars = others; // une seule voiture par joueur : l'ancienne est rangée
  for (const c of cars) if (c.owner === p) c.owner = null;
  p.coins -= CAR_PRICE;
  sendPurse(p);
  const car = { id: nextId++, owner: p, driver: null, ...spot, v: 0, steer: 0, vy: 0, px: 0, pz: 0, hp: CAR.hp, emptySince: now };
  cars.push(car);
  drive(p, car);
}

// Monter dans une voiture libre, ou en descendre.
function enterCar(p, id) {
  const mine = carOf(p);
  if (mine) {
    const to = exitSpot(mine);
    if (!to) return send(p.ws, { type: 'note', text: 'Impossible de descendre ici' });
    leaveVehicle(p);
    Object.assign(p, to);
    return send(p.ws, { type: 'drive', on: false, ...to });
  }
  const car = cars.find((c) => c.id === id);
  if (!car || car.driver || heli.pilot === p) return;
  if (Math.hypot(p.x - car.x, p.z - car.z) > CAR.reach + 0.7 || Math.abs(p.y - car.y) > 2) return;
  drive(p, car);
}

function moveCar(car, m) {
  if (![m.x, m.y, m.z, m.yaw, m.v, m.steer].every(Number.isFinite)) return;
  car.x = Math.min(SIZE_X, Math.max(0, m.x));
  car.y = Math.min(40, Math.max(0, m.y));
  car.z = Math.min(SIZE_Z, Math.max(0, m.z));
  car.v = Math.min(CAR.speed, Math.max(-CAR.speed, m.v));
  car.steer = Math.min(1, Math.max(-1, m.steer));
  car.yaw = m.yaw;
  Object.assign(car.driver, carSeat(car), { yaw: m.yaw });
}

// ---------- Amongus ----------
// Un joueur en vie depuis 100 secondes en reçoit un, dans une explosion (sans dégâts).
function landHunter(b) {
  Object.assign(b, nearSpawn(b.target), { hp: BOT_HP, deadUntil: 0, goal: null, wait: 0, hop: null });
  boom({ ...b, y: b.y + 1 }, 1.2);
  send(b.target.ws, { type: 'hunted' });
}
function updateHunters(dt, now) {
  // Il disparaît avec sa cible, et revient comme un nextbot s'il est tué.
  hunters = hunters.filter((b) => b.target.alive && !b.target.god && players.has(b.target.ws));
  for (const p of players.values()) {
    if (!p.alive || p.god || p.hunted || now - p.since < HUNT.after) continue;
    p.hunted = true;
    const b = { id: nextId++, name: 'Amongus', speed: HUNT.speed, target: p };
    hunters.push(b);
    landHunter(b);
  }
  for (const b of hunters) {
    if (b.deadUntil) { if (now > b.deadUntil) landHunter(b); continue; }
    moveBot(b, canCatch(b.target, now) ? [b.target] : [], [...bots, ...hunters].filter((o) => !o.deadUntil), dt);
  }
}

// ---------- Nuke ----------
function buyNuke(p) {
  if (!atVendor(p) || heli.pilot === p || carOf(p)) return;
  if (nuke) return send(p.ws, { type: 'note', text: 'Une nuke est déjà en route' });
  if (razed) return send(p.ws, { type: 'note', text: 'Il n’y a plus rien à raser, attends la reconstruction' });
  if (p.coins < NUKE_PRICE) return send(p.ws, { type: 'note', text: `Il te manque ${gems(NUKE_PRICE - p.coins)} pour la nuke` });
  p.coins -= NUKE_PRICE;
  sendPurse(p);
  nuke = { by: p, at: Date.now() + NUKE.delay };
  broadcast({ type: 'nuke', by: p.name, id: p.id, ms: NUKE.delay });
}

// ---------- Tir depuis les airs ----------
// L'acheteur quitte le sol : il voit toute la map et lâche ses missiles où il clique.
function buyRaid(p) {
  const now = Date.now();
  if (!atVendor(p) || p.down || heli.pilot === p || carOf(p)) return;
  if (nuke) return send(p.ws, { type: 'note', text: 'Pas de vol pendant une alerte nucléaire' });
  if (p.coins < RAID_PRICE) return send(p.ws, { type: 'note', text: `Il te manque ${gems(RAID_PRICE - p.coins)} pour le tir depuis les airs` });
  p.coins -= RAID_PRICE;
  p.weapon = null;
  p.raid = { left: RAID.missiles, until: now + RAID.time, next: 0, end: 0 };
  sendPurse(p);
  send(p.ws, { type: 'raid', on: true, left: RAID.missiles, ms: RAID.time });
  broadcast({ type: 'raider', by: p.name, id: p.id });
}
function dropMissile(p, m) {
  const now = Date.now(), { raid } = p;
  if (!raid.left || now < raid.next - 150 || ![m.x, m.z].every(Number.isFinite)) return;
  raid.next = now + RAID.cooldown;
  raid.left--;
  rockets.push({ ...createMissile(m.x, m.z), id: nextId++, by: p, raid: true });
  send(p.ws, { type: 'raid', left: raid.left });
}
// Retour au sol, là où il était, avec la même protection qu'en apparaissant.
function endRaid(p, now) {
  p.raid = null;
  p.safeUntil = now + SAFE_MS;
  send(p.ws, { type: 'raid', on: false, x: p.x, y: p.y, z: p.z });
}
function updateRaids(dt, now) {
  for (const p of players.values()) {
    if (!p.raid) continue;
    p.since += dt * 1000; // à l'abri : son temps de survie est en pause
    if (now >= p.raid.until) p.raid.left = 0;
    if (p.raid.left || rockets.some((g) => g.raid && g.by === p)) continue;
    p.raid.end ||= now + RAID.linger;
    if (now >= p.raid.end) endRaid(p, now);
  }
}

// Fin du compte à rebours de la nuke : la partie se met en pause et tout le monde regarde la bombe tomber.
function updateNuke(now, dt) {
  if (nuke && now >= nuke.at) {
    scene = { by: nuke.by, impact: now + NUKE.impact, end: now + NUKE.scene };
    nuke = null;
    grenades = []; rockets = []; tomatoes = [];
    for (const p of players.values()) if (p.raid) endRaid(p, now);
    broadcast({ type: 'nuked', by: scene.by.name });
  }
  if (!scene) return;
  for (const p of players.values()) if (p.alive) { p.since += dt * 1000; p.safeUntil = scene.end + SAFE_MS; }
  if (!razed && now >= scene.impact) strike(scene, now);
  if (now >= scene.end) scene = null;
}
// Tue tout le monde sauf l'acheteur, nextbots compris, et rase la map.
// Ces kills comptent au score mais ne rapportent pas de gemmes.
function strike({ by, end }, now) {
  for (const p of players.values()) {
    if (p === by || p.god || !p.alive) continue;
    p.hp = 0;
    by.kills++;
    killPlayer(p, now, { type: 'killed', by: by.name, nuke: true });
    p.respawnAt = end + 1500;
  }
  for (const b of [...bots, ...hunters]) {
    if (b.deadUntil) continue;
    b.hp = 0;
    b.deadUntil = now + BOT_RESPAWN_MS;
    by.kills++;
  }
  cars = cars.filter((c) => c.driver);
  if (!heli.pilot) Object.assign(heli, { hp: 0, deadUntil: now }); // de retour avec son héliport
  drops = [];
  razeMap();
  raiseAt = now + NUKE.rebuild;
  // Les murs repoussent par vagues, du centre vers les bords, juste après les bâtiments.
  ruins.clear();
  for (const cell of BREAKABLE) ruins.set(cell, raiseAt + 1500 + Math.floor(cellDistance(cell, SIZE_X / 2, SIZE_Z / 2) / 10) * NUKE.wave);
  broadcast(wallsMsg());
}
function raise(now) {
  if (!razed || now < raiseAt) return;
  mendAll(); // l'immeuble revient entier
  raiseBuildings();
  if (heli.deadUntil) heli.deadUntil = Math.max(heli.deadUntil, now + 6000); // il attend que son toit soit remonté
  for (const b of [...bots, ...hunters]) b.hop = null;
  for (const o of [...players.values(), ...bots, ...hunters, ...cars, ...drops, heli]) if (o !== heli || !heli.deadUntil) evict(o);
  broadcast(wallsMsg());
}

// ---------- Avion et largage du sniper ----------
function updatePlane(dt, now) {
  nextPlane ||= now + PLANE.every;
  if (now >= nextPlane) {
    nextPlane = now + PLANE.every;
    const spot = dropSpot(), a = Math.random() * Math.PI * 2;
    plane = { ...spot, at: now + (PLANE.reach / PLANE.speed) * 1000 };
    broadcast({ type: 'plane', ...spot, dx: round(Math.cos(a)), dz: round(Math.sin(a)) });
  }
  if (plane && now >= plane.at) {
    drops.push({ id: nextId++, x: plane.x, y: PLANE.y - 2, z: plane.z });
    drops = drops.slice(-PLANE.max); // les plus anciens laissent leur place
    plane = null;
  }
  for (const d of drops) d.y = Math.max(floorAt(d.x, d.z, d.y), d.y - PLANE.fall * dt);
}
function takeDrop(p) {
  const { max } = WEAPONS.sniper;
  const d = p.ammo.sniper < max && drops.find((o) => Math.hypot(p.x - o.x, p.z - o.z) < 1.6 && Math.abs(p.y - o.y) < 1.5);
  if (!d) return;
  drops = drops.filter((o) => o !== d);
  p.ammo.sniper = max;
  send(p.ws, { type: 'ammo', ammo: p.ammo, got: 'sniper' });
}

const isFlat = (p, now) => p.alive && now < p.flatUntil;

// Les joueurs à pied écrasés par une voiture sont aplatis, sans pouvoir rien faire.
function crush(now) {
  for (const c of cars) {
    if (!c.driver) continue;
    for (const p of players.values()) {
      // Une seconde et demie de répit en se relevant, pour pouvoir s'échapper.
      if (p.down || now < p.flatUntil + 1500 || !canHurt(p, now) || carOf(p) || !runsOver(c, p)) continue;
      p.flatUntil = now + CAR.flat;
      p.weapon = null;
      broadcast({ type: 'flat', id: p.id, ms: CAR.flat });
    }
  }
}

function updateCars(dt, now) {
  // Sans conducteur, elle glisse quand on la pousse et retombe.
  for (const c of cars) {
    if (c.driver) continue;
    for (const h of stepCar(c, { f: 0, s: 0, brake: true }, dt, cars.filter((o) => o !== c))) pushCar(h.car, h.px, h.pz, now);
  }
}

// ---------- Hélicoptère ----------
function leaveHeli(p) {
  if (heli.pilot !== p) return;
  heli.pilot = null;
  heli.vy = 0;
  heli.emptySince = Date.now();
}

function hurtHeli(damage, by, now) {
  if (heli.deadUntil || heli.pilot?.god) return;
  const { pilot } = heli;
  heli.hp = Math.max(0, heli.hp - damage);
  if (pilot) send(pilot.ws, { type: 'hurt' });
  if (by !== pilot) send(by.ws, { type: 'hit', killed: !heli.hp });
  if (heli.hp) return;
  heli.deadUntil = now + HELI.respawn;
  heli.pilot = null;
  boom({ ...heli, y: heli.y + 1.2 }, 2);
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
  if (heli.pilot || heli.deadUntil || carOf(p)) return;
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
  if (heli.deadUntil) { if (now > heli.deadUntil && !razed) resetHeli(); return; }
  if (heli.pilot) return;
  // Sans pilote, il retombe.
  const floor = heliFloor(heli.x, heli.z, heli.y + 0.1);
  heli.vy -= 12 * dt;
  heli.y = Math.max(floor, heli.y + heli.vy * dt);
  if (heli.y === floor) { heli.vy = 0; heli.pitch = heli.roll = 0; }
  const away = Math.hypot(heli.x - HOME.x, heli.z - HOME.z) > 4 || Math.abs(heli.y - HOME.y) > 1;
  if (away && !razed && now - heli.emptySince > HELI.idle) {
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
  if (p.down) return;
  const w = WEAPONS[m.weapon];
  if (p.ammo[m.weapon] <= 0) return send(p.ws, { type: 'ammo', ammo: p.ammo });
  // Petite tolérance : les messages n'arrivent jamais à intervalle parfait.
  if (now < p.nextShot - 150) return;
  p.nextShot = Math.max(p.nextShot, now - 150) + w.cooldown;
  if (!w.melee) p.ammo[m.weapon]--;
  p.weapon = m.weapon;
  p.safeUntil = 0; // tirer met fin à la protection de départ

  const from = { x: p.x, y: p.y + EYE, z: p.z };
  const ends = [];
  let smack = false; // coup de livre qui touche
  if (w.melee) {
    const c = meleeHit(from, m.yaw, bodies(now, snapAt(m.t, now)).filter((c) => c.player !== p && !c.heli && !c.car && !c.player?.down), w.reach);
    if (c) {
      smack = true;
      if (c.player && !isFlat(c.player, now)) knock(c.player, p, m.yaw, now);
      hurt(c, w.damage, p, now);
    }
  } else if (m.weapon === 'launcher') {
    grenades.push({ ...createGrenade(from, direction(m.yaw, m.pitch)), id: nextId++, by: p });
  } else if (m.weapon === 'rpg') {
    rockets.push({ ...createRocket(from, direction(m.yaw, m.pitch)), id: nextId++, by: p });
  } else {
    const targets = bodies(now, snapAt(m.t, now)).filter((c) => c.player !== p);
    const damage = new Map();
    for (let i = 0; i < w.pellets; i++) {
      const { hit, end } = castShot(from, direction(m.yaw, m.pitch, m.aim === true ? w.aimSpread ?? w.spread : w.spread), targets, w.range);
      ends.push([round(end.x), round(end.y), round(end.z)]);
      if (hit) damage.set(hit, (damage.get(hit) ?? 0) + w.damage);
    }
    for (const [c, d] of damage) hurt(c, d, p, now);
  }
  broadcast({ type: 'shot', id: p.id, weapon: m.weapon, from: [round(from.x), round(from.y), round(from.z)], ends, smack });
}

// Envoie valser un joueur. Son navigateur calcule la chute, comme pour ses déplacements.
function knock(p, by, yaw, now) {
  leaveVehicle(p); // un conducteur est éjecté
  p.down = true;
  p.downAt = now;
  const dx = p.x - by.x, dz = p.z - by.z, d = Math.hypot(dx, dz);
  const [x, z] = d > 0.3 ? [dx / d, dz / d] : [-Math.sin(yaw), -Math.cos(yaw)];
  broadcast({ type: 'knock', id: p.id, x: round(p.x), y: round(p.y), z: round(p.z), dx: round(x), dz: round(z) });
}

function updateGrenades(dt, now) {
  grenades = grenades.filter((g) => {
    const targets = bodies(now);
    if (!stepGrenade(g, dt, targets.filter((c) => c.player !== g.by || g.age > 0.4))) return true;
    boom(g, 1);
    explode(g, WEAPONS.launcher, targets, g.by, now);
    return false;
  });
}

function updateRockets(dt, now) {
  rockets = rockets.filter((g) => {
    const rpg = g.raid ? { ...RAID, lethal: true } : WEAPONS.rpg;
    const targets = bodies(now);
    if (!stepRocket(g, dt, targets.filter((c) => c.player !== g.by))) return true;
    boom(g, g.raid ? 2.2 : 1.4);
    // Qui est propulsé : calculé avant que les murs tombent, comme les dégâts.
    const pushed = g.raid ? [] : [...players.values()].filter((p) => p.alive && !p.down && !isFlat(p, now) && heli.pilot !== p && !carOf(p) && blastDamage(g, playerBody(p), rpg.radius, 100) > 0);
    explode(g, rpg, targets, g.by, now);
    for (const p of pushed) {
      const v = p.alive && blastPush(g, p, rpg);
      if (v) send(p.ws, { type: 'blast', ...v });
    }
    if (g.raid && !razed) smash(piecesNear(g, RAID.breach), now); // seuls les missiles du ciel percent l'immeuble
    const walls = g.y < WALL_H + 1 ? wallsNear(g.x, g.z, rpg.hole) : [];
    for (const cell of walls) { openWall(cell); ruins.set(cell, now + rpg.rebuild); }
    if (walls.length) broadcast(wallsMsg());
    return false;
  });
}

const wallsMsg = () => ({ type: 'walls', broken: [...ruins.keys()], razed });

// ---------- Trous dans l'immeuble ----------
const piecesMsg = () => ({ type: 'pieces', gone: [...holes.keys()] });
floating(); // prépare le calcul au démarrage, pas en pleine partie
function smash(ids, now) {
  if (!ids.length) return;
  setPieces(ids, true);
  const loose = floating(); // ce qui ne tient plus à rien tombe aussi
  setPieces(loose, true);
  for (const i of [...ids, ...loose]) holes.set(i, now + RAID.mend);
  replanAt ||= now + 300;
  broadcast(piecesMsg());
}
function mendAll() {
  if (!holes.size) return;
  setPieces(holes.keys(), false);
  holes.clear();
  replanAt = 0;
  broadcast(piecesMsg());
}
// Répare l'immeuble, sauf là où quelqu'un ou un véhicule se trouve.
function mend(now) {
  if (razed) return;
  const due = [...holes].filter(([, at]) => now >= at).map(([i]) => i);
  if (due.length) {
    const around = [[heli, 3.5, 3.5], ...cars.map((c) => [c, 3, 2.5]), ...[...bots, ...hunters].filter((b) => !b.deadUntil).map((b) => [b, 1.6, 4]),
      ...[...players.values()].filter((p) => p.alive).map((p) => [p, 0.8, 2.2])];
    const free = due.filter((i) => {
      const b = PIECES[i];
      return !around.some(([o, r, h]) => o.x > b.x0 - r && o.x < b.x1 + r && o.z > b.z0 - r && o.z < b.z1 + r && o.y + h > b.y0 && o.y < b.y1 - 0.05);
    });
    if (free.length) {
      setPieces(free, false);
      for (const i of free) holes.delete(i);
      replanAt ||= now + 300;
      broadcast(piecesMsg());
    }
  }
  if (replanAt && now >= replanAt) { replanAt = 0; replan(); }
}

// Reconstruit les murs, sauf si quelqu'un ou un véhicule s'y trouve : on attend alors qu'il parte.
function rebuildWalls(now) {
  const due = [...ruins].filter(([, at]) => now >= at).map(([cell]) => cell);
  if (!due.length) return;
  const around = [[heli, 3.5], ...cars.map((c) => [c, 3.5]), ...[...bots, ...hunters].filter((b) => !b.deadUntil).map((b) => [b, 1.6]),
    ...[...players.values()].filter((p) => p.alive).map((p) => [p, 2.2])];
  const free = due.filter((cell) => around.every(([o, r]) => cellDistance(cell, o.x, o.z) > r));
  for (const cell of free) { closeWall(cell); ruins.delete(cell); }
  if (free.length) broadcast(wallsMsg());
}

// Un mort lance une tomate sur son tueur, depuis la caméra qui le suit.
function throwTomato(p, m) {
  const now = Date.now(), k = p.killer;
  if (!k?.alive || k.raid || now < p.nextTomato || ![m.x, m.y, m.z, m.yaw, m.pitch].every(Number.isFinite)) return;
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
    if (Math.hypot(p.x - k.x, p.z - k.z) > 1.4 || Math.abs(p.y - heightAt(k.cx, k.cz)) > 1) continue; // sur une caisse, si elle est debout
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

// Tchat : texte court, pas plus d'un message toutes les 700 ms. Rien n'est conservé.
function say(p, raw) {
  const now = Date.now(), text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX) : '';
  if (!text || now < (p.nextChat ?? 0)) return;
  p.nextChat = now + 700;
  broadcast({ type: 'chat', id: p.id, name: p.name, text });
}

// ---------- Console admin (touche ²) ----------
let nextLogin = 0; // un essai de mot de passe toutes les 500 ms au plus, tous joueurs confondus
function consoleLogin(ws, given) {
  const answer = (ok, text) => send(ws, { type: 'console', ok, text });
  if (!CONSOLE_PASSWORD) return answer(false, 'Console désactivée : CONSOLE_PASSWORD n’est pas défini sur le serveur');
  const now = Date.now();
  if (now < nextLogin) return answer(false, 'Trop d’essais, attends une seconde');
  nextLogin = now + 500;
  const digest = (s) => createHash('sha256').update(s).digest();
  ws.admin = typeof given === 'string' && timingSafeEqual(digest(given), digest(CONSOLE_PASSWORD));
  answer(ws.admin, ws.admin ? 'Connecté. Tape help pour voir les commandes.' : 'Mot de passe incorrect');
}
const COMMANDS = {
  help: () => 'addmoney [nombre] : te donne des gemmes (50 par défaut) ; godmod : active ou coupe l’invincibilité',
  // Les monstres l'ignorent et rien ne le blesse. Son temps de survie est en pause, pour ne pas fausser les scores.
  godmod(p) {
    p.god = !p.god;
    if (p.god) { p.hunted = false; p.flatUntil = 0; }
    send(p.ws, { type: 'god', on: p.god });
    return p.god ? 'Godmod activé : les monstres t’ignorent et tu ne prends plus de dégâts' : 'Godmod désactivé';
  },
  addmoney(p, arg = '50') {
    const n = Number(arg);
    if (!Number.isInteger(n) || n < 1 || n > 9999) return 'Utilisation : addmoney 50 (entre 1 et 9999)';
    p.coins += n;
    sendPurse(p);
    return `+${gems(n)}, tu en as ${p.coins}`;
  },
};
function runCommand(ws, p, line) {
  if (!ws.admin) return send(ws, { type: 'console', ok: false, text: 'Entre d’abord le mot de passe' });
  const [name, ...args] = String(line ?? '').trim().split(/\s+/);
  const command = Object.hasOwn(COMMANDS, name.toLowerCase()) ? COMMANDS[name.toLowerCase()] : null;
  send(ws, { type: 'console', ok: true, text: command ? command(p, ...args) : 'Commande inconnue, tape help' });
}

const round = (v) => Math.round(v * 100) / 100;

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('error', () => {});
  send(ws, { type: 'hello', version: VERSION });
  send(ws, botsMsg());
  send(ws, wallsMsg());
  send(ws, piecesMsg());
  send(ws, namesMsg());

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const p = players.get(ws);
    if (m?.type === 'join' && !p) {
      if (players.size >= MAX_PLAYERS) return send(ws, { type: 'full' });
      const np = { id: nextId++, name: String(m.name ?? '').trim().slice(0, 16) || 'Joueur', yaw: 0, best: 0, kills: 0, coins: 0, boots: false, god: false, ws };
      players.set(ws, np);
      send(ws, { type: 'welcome', id: np.id });
      sendPurse(np);
      spawn(ws, np);
      broadcast(namesMsg());
    } else if (m?.type === 'login' && p) {
      consoleLogin(ws, m.password);
    } else if (m?.type === 'command' && p) {
      runCommand(ws, p, m.line);
    } else if (m?.type === 'chat' && p) {
      say(p, m.text);
    } else if (p && scene) { // cinématique : personne ne bouge
    } else if (p && isFlat(p, Date.now())) { // aplati : il ne peut rien faire
      if (m?.type === 'move' && Number.isFinite(m.y)) p.y = Math.min(p.y, Math.max(0, m.y));
    } else if (p?.raid) { // dans le ciel : il ne peut que bombarder
      if (m?.type === 'missile') dropMissile(p, m);
    } else if (m?.type === 'raid' && p?.alive) {
      buyRaid(p);
    } else if (m?.type === 'board' && p?.alive) {
      board(p);
    } else if (m?.type === 'order' && p?.alive) {
      orderCar(p);
    } else if (m?.type === 'buy' && p?.alive) {
      buyBoots(p);
    } else if (m?.type === 'nuke' && p?.alive) {
      buyNuke(p);
    } else if (m?.type === 'car' && p?.alive) {
      enterCar(p, m.id);
    } else if (p && carOf(p)) { // au volant
      if (m?.type === 'steer') moveCar(carOf(p), m);
      else if (m?.type === 'bump') bumpCar(carOf(p), m);
    } else if (p && heli.pilot === p) { // aux commandes : ni marche, ni arme à la main
      if (m?.type === 'fly') fly(m);
      else if (m?.type === 'gun') shootGun(p, m);
    } else if (m?.type === 'move' && p?.alive) {
      if (![m.x, m.y, m.z, m.yaw].every(Number.isFinite)) return;
      p.x = Math.min(SIZE_X, Math.max(0, m.x));
      p.y = Math.min(40, Math.max(0, m.y));
      p.z = Math.min(SIZE_Z, Math.max(0, m.z));
      p.yaw = m.yaw;
      // À terre jusqu'à ce que son navigateur dise le contraire (les premiers messages peuvent dater d'avant le coup).
      const since = Date.now() - p.downAt;
      p.down = since < 700 || (m.down === true && since < THROW.max * 1000 + 500);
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
    leaveVehicle(p);
    for (const c of cars) if (c.owner === p) c.owner = null;
    players.delete(ws);
    broadcast(namesMsg());
  });
});

// Un pas de jeu (suspendu pendant la cinématique de la nuke).
function simulate(now, dt) {
  raise(now);
  rebuildWalls(now);
  mend(now);
  for (const b of bots) {
    if (b.deadUntil && now > b.deadUntil) {
      Object.assign(b, farSpawn([...players.values()]), { hp: BOT_HP, deadUntil: 0, goal: null, wait: 0, hop: null });
    }
  }
  for (const p of players.values()) p.flying = heli.pilot === p; // les bots peuvent bondir jusqu'à l'hélico
  const prey = [...players.values()].filter((p) => canCatch(p, now));
  const living = bots.filter((b) => !b.deadUntil);
  const pack = [...living, ...hunters.filter((b) => !b.deadUntil)]; // nextbots et amongus se font la courte échelle
  for (const b of living) moveBot(b, prey, pack, dt);
  updateHunters(dt, now);
  updatePlane(dt, now);
  updateGrenades(dt, now);
  updateRockets(dt, now);
  updateRaids(dt, now);
  updateTomatoes(dt);
  updateHeli(dt, now);
  updateCars(dt, now);
  crush(now);

  for (const [ws, p] of players) {
    if (p.alive) {
      if (p.god && !p.raid) p.since += dt * 1000;
      p.best = Math.max(p.best, now - p.since);
      const flying = heli.pilot === p;
      if (!flying && !p.raid && !carOf(p)) { updatePickups(p, now); takeDrop(p); }
      const hit = prey.includes(p) && !p.raid && [...bots, ...hunters].find((b) => !b.deadUntil && (!b.target || b.target === p) && Math.hypot(b.x - p.x, b.z - p.z) < (flying ? 2.6 : CATCH_DIST) && Math.abs(b.y - p.y) < CATCH_HEIGHT);
      if (hit) killPlayer(p, now, { type: 'caught', bot: hit.id, hunter: !!hit.target });
    } else if (now >= p.respawnAt) {
      spawn(ws, p);
    }
  }
}

let last = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!players.size) {
    if (holes.size) { mendAll(); replan(); }
    if (ruins.size) {
      if (razed) raiseBuildings();
      for (const cell of ruins.keys()) closeWall(cell);
      ruins.clear();
      broadcast(wallsMsg());
    }
    rockets = []; grenades = []; tomatoes = []; history = []; cars = []; resetHeli();
    hunters = []; drops = []; nuke = scene = plane = null; nextPlane = 0;
    return;
  }
  updateNuke(now, dt);
  if (!scene) simulate(now, dt);

  history = history.filter((h) => now - h.t < REWIND_MS + TICK);
  history.push({
    t: now,
    p: new Map([...players.values()].filter((p) => p.alive).map((p) => [p, { x: p.x, y: p.y, z: p.z }])),
    c: new Map(cars.map((c) => [c, { x: c.x, y: c.y, z: c.z, yaw: c.yaw }])),
    h: { x: heli.x, y: heli.y, z: heli.z, yaw: heli.yaw },
    b: new Map([...bots, ...hunters].filter((b) => !b.deadUntil).map((b) => [b, { x: b.x, y: b.y, z: b.z }])),
  });

  const r = round;
  broadcast({
    type: 'state',
    t: now,
    p: [...players.values()].map((p) => [p.id, r(p.x), r(p.y), r(p.z), r(p.yaw), p.alive ? (p.raid ? 4 : isFlat(p, now) ? 3 : p.down ? 2 : 1) : 0, p.alive ? now - p.since : 0, p.best,
      p.hp, p.kills, ORDER.indexOf(p.weapon), p.boots ? 1 : 0]),
    b: bots.map((b) => [b.id, r(b.x), r(b.y), r(b.z), b.deadUntil ? 0 : b.hp]),
    a: hunters.map((b) => [b.id, r(b.x), r(b.y), r(b.z), b.deadUntil ? 0 : b.hp, b.target.id]),
    d: drops.map((d) => [d.id, r(d.x), r(d.y), r(d.z)]),
    g: [...grenades, ...tomatoes].map((g) => [g.id, r(g.x), r(g.y), r(g.z), tomatoes.includes(g) ? 1 : 0])
      .concat(rockets.map((g) => [g.id, r(g.x), r(g.y), r(g.z), g.raid ? 3 : 2])),
    h: [r(heli.x), r(heli.y), r(heli.z), r(heli.yaw), r(heli.pitch), r(heli.roll), heli.deadUntil ? 0 : heli.hp, heli.pilot?.id ?? 0],
    c: cars.map((c) => [c.id, r(c.x), r(c.y), r(c.z), r(c.yaw), r(c.v), r(c.steer), c.driver?.id ?? 0, c.hp]),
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
