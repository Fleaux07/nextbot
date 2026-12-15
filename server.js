import { createServer } from 'node:http';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { WebSocketServer } from 'ws';
import { SIZE_X, SIZE_Z } from './public/map.js';
import { farSpawn, moveBot } from './bots.js';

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
const RESPAWN_MS = 3000;
const SAFE_MS = 3000;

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
app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules/three/build')));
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
let nextId = 1;

const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const ws of wss.clients) if (ws.readyState === 1) ws.send(data);
}

const botsMsg = () => ({ type: 'bots', bots: roster(), custom: custom.length > 0, locked: !!ADMIN_CODE });
const namesMsg = () => ({ type: 'players', players: [...players.values()].map((p) => ({ id: p.id, name: p.name })) });

function syncBots() {
  bots = roster().map((def) => bots.find((b) => b.id === def.id)
    ?? { id: def.id, speed: def.speed, goal: null, ...farSpawn([...players.values()]) });
  broadcast(botsMsg());
}

function spawn(ws, p) {
  Object.assign(p, farSpawn(bots), { y: 0, alive: true, since: Date.now() });
  send(ws, { type: 'spawn', x: p.x, z: p.z });
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('error', () => {});
  send(ws, botsMsg());
  send(ws, namesMsg());

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const p = players.get(ws);
    if (m?.type === 'join' && !p) {
      if (players.size >= MAX_PLAYERS) return send(ws, { type: 'full' });
      const np = { id: nextId++, name: String(m.name ?? '').trim().slice(0, 16) || 'Joueur', yaw: 0, best: 0 };
      players.set(ws, np);
      send(ws, { type: 'welcome', id: np.id });
      spawn(ws, np);
      broadcast(namesMsg());
    } else if (m?.type === 'move' && p?.alive) {
      if (![m.x, m.y, m.z, m.yaw].every(Number.isFinite)) return;
      p.x = Math.min(SIZE_X, Math.max(0, m.x));
      p.y = Math.min(10, Math.max(0, m.y));
      p.z = Math.min(SIZE_Z, Math.max(0, m.z));
      p.yaw = m.yaw;
    }
  });

  ws.on('close', () => { if (players.delete(ws)) broadcast(namesMsg()); });
});

let last = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!players.size) return;

  const prey = [...players.values()].filter((p) => p.alive && now - p.since > SAFE_MS);
  for (const b of bots) moveBot(b, prey, bots, dt);

  for (const [ws, p] of players) {
    if (p.alive) {
      p.best = Math.max(p.best, now - p.since);
      const hit = prey.includes(p) && bots.find((b) => Math.hypot(b.x - p.x, b.z - p.z) < CATCH_DIST);
      if (hit) {
        p.alive = false;
        p.diedAt = now;
        send(ws, { type: 'caught', bot: hit.id, time: now - p.since });
      }
    } else if (now - p.diedAt > RESPAWN_MS) {
      spawn(ws, p);
    }
  }

  const r = (v) => Math.round(v * 100) / 100;
  broadcast({
    type: 'state',
    p: [...players.values()].map((p) => [p.id, r(p.x), r(p.y), r(p.z), r(p.yaw), p.alive ? 1 : 0, p.alive ? now - p.since : 0, p.best]),
    b: bots.map((b) => [b.id, r(b.x), r(b.z)]),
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
