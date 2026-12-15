import * as THREE from 'three';
import { CELL, COLS, ROWS, SIZE_X, SIZE_Z, WALL_H, CRATE_H, GRID, center, heightAt, toCell } from './map.js';

const $ = (id) => document.getElementById(id);
const WALK = 6.5, SPRINT = 11.5, GRAVITY = 24, JUMP = 9, EYE = 1.65, RADIUS = 0.4;

// ---------- Scène ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb0bd);
scene.fog = new THREE.Fog(0x9fb0bd, 18, 85);
const camera = new THREE.PerspectiveCamera(78, 1, 0.1, 200);
camera.rotation.order = 'YXZ';

scene.add(new THREE.HemisphereLight(0xdfeaf2, 0x5d6650, 1.7));
const sun = new THREE.DirectionalLight(0xfff0d0, 2.2);
sun.position.set(SIZE_X / 2 + 45, 70, SIZE_Z / 2 + 25);
sun.target.position.set(SIZE_X / 2, 0, SIZE_Z / 2);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, far: 200 });
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);

function canvasTexture(size, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 8;
  return t;
}
function speckle(g, s, base, n, alpha) {
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * alpha})`;
    g.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
}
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
}
addBoxes('#', WALL_H, wallTex);
addBoxes('c', CRATE_H, crateTex);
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
  const bot = { def, sprite, audio: new THREE.PositionalAudio(listener), buffer: null, tx: null, tz: null, loaded: false, gone: false, animate: null };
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
  b.sprite.material.map?.dispose();
  b.sprite.material.dispose();
  bots.delete(id);
}

// ---------- Autres joueurs ----------
const others = new Map(); // id -> { group, tx, ty, tz, yaw }
let names = new Map();
const bodyGeo = new THREE.CapsuleGeometry(0.4, 0.9, 6, 14);
const visorGeo = new THREE.BoxGeometry(0.5, 0.2, 0.25);

function addOther(id) {
  const group = new THREE.Group();
  const color = new THREE.Color().setHSL((id * 0.381) % 1, 0.75, 0.5);
  const body = new THREE.Mesh(bodyGeo, new THREE.MeshLambertMaterial({ color }));
  body.position.y = 0.85;
  const visor = new THREE.Mesh(visorGeo, new THREE.MeshLambertMaterial({ color: 0x111111 }));
  visor.position.set(0, 1.35, -0.33);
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
  group.add(body, visor, tag);
  scene.add(group);
  const o = { group, body, visor, tag, fresh: true };
  others.set(id, o);
  return o;
}
function removeOther(id) {
  const o = others.get(id);
  scene.remove(o.group);
  o.body.material.dispose(); o.visor.material.dispose();
  o.tag.material.map.dispose(); o.tag.material.dispose();
  others.delete(id);
}

// ---------- Réseau ----------
const me = { id: null, x: SIZE_X / 2, y: 0, z: SIZE_Z / 2, vy: 0, yaw: 0, pitch: 0, alive: false, grounded: true, stamina: 1, tired: false };
const keys = new Set();
let ws, joined = false, menuOpen = true, scareAudio = null;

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
    me.alive = false;
    if (joined) openMenu();
    $('status').textContent = 'Connexion perdue, nouvelle tentative…';
    setTimeout(connect, 2000);
  };
}
const send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
const join = () => send({ type: 'join', name: $('nick').value });

const handlers = {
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
  spawn(m) {
    Object.assign(me, { x: m.x, y: 0, z: m.z, vy: 0, pitch: 0, alive: true, stamina: 1, tired: false });
    me.y = tallest(m.x, m.z, CRATE_H); // apparition possible sur une caisse
    me.yaw = openYaw(m.x, m.z);
    $('scare').hidden = true;
    stopScareSound();
  },
  caught(m) {
    me.alive = false;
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
    for (const [id, x, z] of m.b) {
      const b = bots.get(id);
      if (b) { b.tx = x; b.tz = z; }
    }
    for (const [id, x, y, z, yaw, alive] of m.p) {
      if (id === me.id) continue;
      const o = others.get(id) ?? addOther(id);
      if (alive && !o.alive) o.fresh = true; // réapparition : pas de glissade
      Object.assign(o, { tx: x, ty: y, tz: z, yaw, alive });
      o.group.visible = !!alive;
    }
    showScores(m.p);
  },
};
function stopScareSound() {
  if (scareAudio?.isPlaying) scareAudio.stop();
  scareAudio = null;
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
    s.textContent = `${Math.floor(p[7] / 1000)} s`;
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

const lockPointer = () => Promise.resolve($('view').requestPointerLock?.()).catch(() => {});
function openMenu() {
  menuOpen = true;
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
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && !menuOpen) openMenu(); });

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
  if (e.code === 'Escape') return openMenu();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
$('view').addEventListener('click', () => { if (!menuOpen && !document.pointerLockElement) lockPointer(); });
addEventListener('mousemove', (e) => {
  // Sans capture de la souris (refusée par certains navigateurs), on regarde en glissant.
  if (menuOpen || (!document.pointerLockElement && !e.buttons)) return;
  me.yaw -= e.movementX * 0.0022;
  me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - e.movementY * 0.0022));
});

// ---------- Physique ----------
// Plus haut obstacle sous le joueur, sans dépasser limit.
function tallest(x, z, limit) {
  let h = 0;
  for (const cx of [toCell(x - RADIUS), toCell(x + RADIUS)])
    for (const cz of [toCell(z - RADIUS), toCell(z + RADIUS)]) {
      const c = heightAt(cx, cz);
      if (c <= limit) h = Math.max(h, c);
    }
  return h;
}
// Direction la plus dégagée, pour ne pas apparaître face à un mur.
function openYaw(x, z) {
  let best = 0, bestLen = -1;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    let len = 0;
    while (len < 60 && tallest(x - Math.sin(a) * len, z - Math.cos(a) * len, Infinity) < WALL_H) len += 0.5;
    if (len > bestLen) { bestLen = len; best = a; }
  }
  return best;
}
const blocked = (x, z, y) => tallest(x, z, Infinity) > y + 0.1;

function movePlayer(dt) {
  const on = (...c) => c.some((k) => keys.has(k));
  let f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
  let s = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
  const len = Math.hypot(f, s);
  if (len) { f /= len; s /= len; }

  const sprint = len > 0 && on('ShiftLeft', 'ShiftRight') && !me.tired;
  me.stamina = Math.max(0, Math.min(1, me.stamina + (sprint ? -dt / 6 : dt / 5)));
  if (me.stamina === 0) me.tired = true;
  else if (me.stamina > 0.3) me.tired = false;

  const v = (sprint ? SPRINT : WALK) * dt;
  const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
  const dx = (-sin * f + cos * s) * v, dz = (-cos * f - sin * s) * v;
  if (!blocked(me.x + dx, me.z, me.y)) me.x += dx;
  if (!blocked(me.x, me.z + dz, me.y)) me.z += dz;

  if (me.grounded && on('Space')) me.vy = JUMP;
  const floor = tallest(me.x, me.z, me.y + 0.1);
  me.vy -= GRAVITY * dt;
  me.y += me.vy * dt;
  me.grounded = me.y <= floor;
  if (me.grounded) { me.y = floor; me.vy = 0; }
}

// ---------- Boucle ----------
let last = performance.now(), lastSend = 0;
renderer.setAnimationLoop((now) => {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  const k = 1 - Math.exp(-14 * dt);

  if (joined) {
    if (me.alive) {
      movePlayer(dt);
      if (now - lastSend > 50) {
        lastSend = now;
        send({ type: 'move', x: me.x, y: me.y, z: me.z, yaw: me.yaw });
      }
    }
    camera.position.set(me.x, me.y + EYE, me.z);
    camera.rotation.set(me.pitch, me.yaw, 0);
  } else { // vue tournante derrière le menu
    const a = now / 16000;
    camera.position.set(SIZE_X / 2 + Math.cos(a) * 34, 17, SIZE_Z / 2 + Math.sin(a) * 34);
    camera.lookAt(SIZE_X / 2, 0, SIZE_Z / 2);
  }

  let nearest = Infinity;
  for (const b of bots.values()) {
    b.animate?.(now);
    if (b.tx === null) continue;
    const p = b.sprite.position;
    const y = heightAt(toCell(b.tx), toCell(b.tz)) + b.sprite.scale.y / 2;
    if (!b.sprite.visible && b.loaded) { b.sprite.visible = true; p.set(b.tx, y, b.tz); }
    p.x += (b.tx - p.x) * k;
    p.y += (y - p.y) * k;
    p.z += (b.tz - p.z) * k;
    nearest = Math.min(nearest, Math.hypot(p.x - me.x, p.z - me.z));
  }
  for (const o of others.values()) {
    if (o.tx === undefined) continue;
    const p = o.group.position;
    if (o.fresh) { p.set(o.tx, o.ty, o.tz); o.fresh = false; }
    p.x += (o.tx - p.x) * k; p.y += (o.ty - p.y) * k; p.z += (o.tz - p.z) * k;
    o.group.rotation.y = o.yaw;
  }

  $('danger').style.opacity = joined && me.alive ? Math.max(0, Math.min(0.8, 1 - nearest / 16)) : 0;
  $('stamina').firstElementChild.style.transform = `scaleX(${me.stamina})`;
  $('stamina').style.opacity = me.tired ? 0.5 : 1;
  renderer.render(scene, camera);
});

connect();
