// Côté visuel et sonore des armes : modèles 3D, traînées de balles, explosions, barres de vie.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { center, heightAt } from './map.js';
import { PICKUPS } from './weapons.js';

// ---------- Modèles (le canon pointe vers -z) ----------
const mats = {
  dark: new THREE.MeshLambertMaterial({ color: 0x2b2e33 }),
  steel: new THREE.MeshLambertMaterial({ color: 0x7c828b }),
  wood: new THREE.MeshLambertMaterial({ color: 0x8a5128 }),
  green: new THREE.MeshLambertMaterial({ color: 0x4d6334 }),
};
const box = (mat, w, h, d, x, y, z, rx = 0) => ({ geo: new THREE.BoxGeometry(w, h, d), mat, pos: [x, y, z], rx });
const tube = (mat, r, len, x, y, z) => ({ geo: new THREE.CylinderGeometry(r, r, len, 16), mat, pos: [x, y, z], rx: Math.PI / 2 });

const cone = (mat, r, len, x, y, z, rx = -Math.PI / 2) => ({ geo: new THREE.ConeGeometry(r, len, 16), mat, pos: [x, y, z], rx });

const PARTS = {
  pistol: [
    box('steel', .05, .06, .28, 0, .03, -.08), box('dark', .045, .04, .22, 0, -.02, -.05),
    box('dark', .045, .15, .07, 0, -.1, .03, .2),
  ],
  rifle: [
    box('dark', .06, .1, .42, 0, 0, -.05), tube('steel', .016, .3, 0, .02, -.4), box('green', .065, .07, .2, 0, 0, -.28),
    box('dark', .045, .2, .08, 0, -.13, -.1, -.2), box('dark', .045, .13, .06, 0, -.1, .1, .25),
    box('green', .05, .1, .2, 0, -.02, .25), box('dark', .02, .04, .1, 0, .07, -.05),
  ],
  shotgun: [
    tube('steel', .022, .62, 0, .03, -.3), tube('dark', .02, .5, 0, -.02, -.25), box('wood', .065, .06, .17, 0, -.02, -.32),
    box('dark', .055, .1, .2, 0, 0, .03), box('wood', .05, .1, .28, 0, -.05, .25, .15),
  ],
  launcher: [
    tube('green', .065, .4, 0, .02, -.33), tube('dark', .072, .04, 0, .02, -.53), tube('dark', .11, .18, 0, 0, -.05),
    box('green', .06, .09, .3, 0, 0, .17), box('dark', .045, .15, .06, 0, -.12, .12, .25),
  ],
  sniper: [
    tube('steel', .016, .75, 0, .02, -.5), tube('dark', .026, .1, 0, .02, -.9), box('dark', .055, .08, .36, 0, 0, -.02),
    box('wood', .05, .1, .34, 0, -.04, .3, .12), box('wood', .06, .05, .3, 0, -.03, -.26), box('dark', .04, .12, .06, 0, -.1, .1, .25),
    tube('dark', .032, .26, 0, .1, -.04), tube('dark', .042, .05, 0, .1, -.18), tube('steel', .04, .04, 0, .1, .1), box('dark', .02, .06, .03, 0, .06, -.04),
  ],
  rpg: [
    tube('steel', .035, .95, 0, 0, -.05), tube('wood', .055, .3, 0, 0, .05), cone('dark', .07, .16, 0, 0, .5, Math.PI / 2),
    tube('green', .075, .16, 0, 0, -.56), cone('green', .075, .2, 0, 0, -.74), box('dark', .04, .16, .06, 0, -.11, .0, .2),
    box('dark', .04, .14, .05, 0, -.1, -.22, .2), box('dark', .02, .08, .03, .03, .07, -.15),
  ],
};
// Roquette en vol, la pointe vers +z (pour lookAt).
const flame = new THREE.MeshBasicMaterial({ color: 0xffb03a });
export function makeRocket() {
  const group = new THREE.Group();
  for (const [geo, mat, z, rx] of [[new THREE.CylinderGeometry(.09, .09, .5, 12), mats.green, 0, Math.PI / 2],
    [new THREE.ConeGeometry(.12, .3, 12), mats.dark, .38, Math.PI / 2], [new THREE.ConeGeometry(.1, .55, 10), flame, -.5, -Math.PI / 2]]) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = z;
    mesh.rotation.x = rx;
    group.add(mesh);
  }
  return group;
}

// Livre de CEJM : des pages entre deux couvertures illustrées.
const cover = new THREE.TextureLoader().load('images/cejmlivre.jpg');
cover.colorSpace = THREE.SRGBColorSpace;
cover.anisotropy = 8;
const bookMats = {
  pages: new THREE.MeshLambertMaterial({ color: 0xeee8d8 }),
  plain: new THREE.MeshLambertMaterial({ color: 0x1b8f7a }),
  cover: new THREE.MeshLambertMaterial({ map: cover, emissive: 0xffffff, emissiveMap: cover, emissiveIntensity: 0.25 }),
};
function makeBook() {
  const group = new THREE.Group(), W = 0.36, H = 0.49, D = 0.07, { pages, plain, cover: image } = bookMats;
  const add = (w, h, d, x, z, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, 0, z);
    group.add(mesh);
  };
  add(W - 0.02, H - 0.03, D - 0.01, 0, 0, pages);
  add(W, H, 0.008, 0, D / 2, [plain, plain, plain, plain, image, plain]);
  add(W, H, 0.008, 0, -D / 2, [plain, plain, plain, plain, plain, image]);
  add(0.008, H, D + 0.008, -W / 2, 0, plain);
  return group;
}

// Modèles d'armes d'assets/3d : [fichier, rotation pour que le canon pointe vers -z].
const FILES = { pistol: ['pistol', Math.PI / 2], rifle: ['ak47', 0], shotgun: ['shotgun', Math.PI / 2], sniper: ['sniper', Math.PI / 2] };
const guns = {}; // type -> modèle chargé
const early = []; // armes créées avant la fin du chargement : [type, groupe]
for (const [type, [file, turn]] of Object.entries(FILES)) {
  new GLTFLoader().load(`/3d/${file}.glb`, ({ scene }) => {
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const { color } = o.material; // couleurs presque noires dans les fichiers : on les éclaircit
      o.material = new THREE.MeshLambertMaterial({ color: color.clone().multiplyScalar(1.8).addScalar(0.025) });
    });
    // Même longueur et même place en main que l'arme dessinée qu'il remplace.
    const model = new THREE.Group().add(scene), old = new THREE.Box3().setFromObject(drawWeapon(type));
    scene.rotation.y = turn;
    const box = new THREE.Box3().setFromObject(model), k = (old.max.z - old.min.z) / (box.max.z - box.min.z);
    scene.scale.multiplyScalar(k);
    scene.position.copy(old.getCenter(new THREE.Vector3())).addScaledVector(box.getCenter(new THREE.Vector3()), -k);
    guns[type] = model;
    for (const [t, group] of early) if (t === type) { group.clear(); group.add(model.clone()); }
  }, undefined, (e) => console.warn(`Modèle introuvable : ${file}`, e));
}

export function makeWeapon(type) {
  if (type === 'book') return makeBook();
  if (guns[type]) return new THREE.Group().add(guns[type].clone());
  const group = drawWeapon(type);
  if (FILES[type]) early.push([type, group]);
  return group;
}
// Arme dessinée avec des formes simples : RPG, lance-grenades, et secours pour les autres.
function drawWeapon(type) {
  const group = new THREE.Group();
  for (const p of PARTS[type]) {
    const mesh = new THREE.Mesh(p.geo, mats[p.mat]);
    mesh.position.set(...p.pos);
    mesh.rotation.x = p.rx;
    group.add(mesh);
  }
  return group;
}

// ---------- Armes et medkits posés dans la map ----------
export function createPickups(scene) {
  const ringGeo = new THREE.RingGeometry(.7, .85, 32).rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd21f });
  const healMat = new THREE.MeshBasicMaterial({ color: 0x4fe06a });
  const medkitTex = new THREE.TextureLoader().load('medkit.png');
  medkitTex.colorSpace = THREE.SRGBColorSpace;
  const medkitMat = new THREE.SpriteMaterial({ map: medkitTex, alphaTest: 0.1 });
  const items = PICKUPS.map(([type, cx, cz]) => {
    const spot = new THREE.Group();
    let gun = null;
    if (type === 'medkit') { // simple image posée au sol, toujours face au joueur
      const image = new THREE.Sprite(medkitMat);
      image.scale.set(1.3, 1.3, 1);
      image.position.y = 0.42;
      spot.add(image);
    } else {
      gun = makeWeapon(type);
      gun.scale.setScalar(2.2);
      spot.add(gun);
    }
    const ring = new THREE.Mesh(ringGeo, type === 'medkit' ? healMat : ringMat);
    ring.position.y = .06;
    spot.add(ring);
    spot.position.set(center(cx), heightAt(cx, cz), center(cz));
    scene.add(spot);
    return { spot, gun, cx, cz };
  });
  return {
    sync: (flags) => flags.forEach((on, i) => { items[i].spot.visible = !!on; }),
    update(now) {
      for (const { spot, gun, cx, cz } of items) {
        spot.position.y = heightAt(cx, cz); // au sol si sa caisse est détruite
        if (!gun) continue;
        gun.rotation.y = now / 900;
        gun.position.y = .9 + Math.sin(now / 400) * .12;
      }
    },
  };
}

// ---------- Barre de vie flottante ----------
export function makeBar(width) {
  const group = new THREE.Group();
  const back = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x111111 }));
  const fill = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x4fd05f }));
  back.scale.set(width + .08, .2, 1);
  fill.renderOrder = 1;
  fill.material.depthFunc = THREE.LessEqualDepth;
  group.add(back, fill);
  group.visible = false;
  return {
    group,
    set(ratio) {
      fill.scale.set(Math.max(.001, width * ratio), .12, 1);
      fill.material.color.set(ratio > .4 ? 0x4fd05f : 0xe04a38);
    },
    dispose() { back.material.dispose(); fill.material.dispose(); group.removeFromParent(); },
  };
}

// ---------- Effets temporaires ----------
export function createEffects(scene) {
  const list = [];
  const lineGeo = new THREE.BoxGeometry(.025, .025, 1);
  const ballGeo = new THREE.SphereGeometry(1, 20, 14);
  const lineCube = new THREE.BoxGeometry(1, 1, 1);
  const shockGeo = new THREE.TorusGeometry(1, .035, 8, 72).rotateX(Math.PI / 2);
  const add = (geo, color, life, update) => {
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    scene.add(mesh);
    list.push({ mesh, age: 0, life, update });
    return mesh;
  };
  return {
    tracer(from, to) {
      const mesh = add(lineGeo, 0xffe9a0, .09, (m, k) => { m.material.opacity = 1 - k; });
      mesh.position.lerpVectors(from, to, .5);
      mesh.scale.z = from.distanceTo(to);
      mesh.lookAt(to);
      const puff = add(ballGeo, 0xd8d2c4, .25, (m, k) => { m.scale.setScalar(.04 + k * .14); m.material.opacity = .8 * (1 - k); });
      puff.position.copy(to);
    },
    boom(at) {
      add(ballGeo, 0xff8a1c, .45, (m, k) => { m.scale.setScalar(.5 + 5 * Math.sqrt(k)); m.material.opacity = .75 * (1 - k); }).position.copy(at);
      add(ballGeo, 0xfff3c0, .2, (m, k) => { m.scale.setScalar(.5 + 2.5 * k); m.material.opacity = 1 - k; }).position.copy(at);
      for (let i = 0; i < 7; i++) {
        const v = new THREE.Vector3(Math.random() - .5, Math.random() * .8, Math.random() - .5).multiplyScalar(5);
        add(ballGeo, 0x55504a, 1 + Math.random() * .5, (m, k) => {
          m.position.copy(at).addScaledVector(v, Math.sqrt(k));
          m.scale.setScalar(.5 + k * 1.1);
          m.material.opacity = .55 * (1 - k);
        });
      }
    },
    // Champignon atomique.
    nuke(x, z, size = 1, shock = 60) {
      const at = new THREE.Vector3(x, 0, z);
      const ring = add(shockGeo, 0xffe2b8, 3.2, (m, k) => { m.scale.setScalar(4 + shock * 3.2 * k); m.material.opacity = .85 * (1 - k); });
      ring.position.set(x, 2, z);
      add(ballGeo, 0xffa53a, 5, (m, k) => { m.scale.setScalar((6 + 30 * Math.sqrt(k)) * size); m.position.set(x, (10 + 45 * k) * size, z); m.material.opacity = .9 * (1 - k); });
      add(ballGeo, 0xfff3c0, 2.5, (m, k) => { m.scale.setScalar((5 + 60 * k) * size); m.material.opacity = .8 * (1 - k); }).position.copy(at);
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4, stem = i < 10, r = stem ? 5 : 14 + (i % 4) * 6;
        add(ballGeo, i % 3 ? 0x6b5f55 : 0x8a7565, 6 + Math.random(), (m, k) => {
          const up = Math.sqrt(k);
          m.position.set(x + Math.cos(a) * r * up * size, (stem ? i * 5 * up : 52 * up + (i % 5) * 3) * size, z + Math.sin(a) * r * up * size);
          m.scale.setScalar((stem ? 5 : 9) * (.4 + up) * size);
          m.material.opacity = .75 * (1 - k * k);
        });
      }
    },
    // Nuage de poussière au ras du sol.
    dust(x, z, size) {
      const y = size * .3, drift = Math.random() * size;
      add(ballGeo, 0x9a8a76, 1.8 + Math.random(), (m, k) => { m.position.set(x, y + drift * k, z); m.scale.setScalar(size * (.35 + .65 * Math.sqrt(k))); m.material.opacity = .5 * (1 - k); });
    },
    smoke(at) {
      add(ballGeo, 0xd9d5cc, .7, (m, k) => { m.scale.setScalar(.1 + k * .35); m.material.opacity = .5 * (1 - k); }).position.copy(at);
    },
    // Mur qui s'écroule : des blocs qui tombent et de la poussière.
    rubble(x, z, height) {
      for (let i = 0; i < 18; i++) {
        const from = new THREE.Vector3(x + (Math.random() - .5) * 3.4, Math.random() * height, z + (Math.random() - .5) * 3.4);
        const v = new THREE.Vector3(from.x - x, 1 + Math.random() * 3, from.z - z).multiply(new THREE.Vector3(1.8, 1.5, 1.8));
        const size = .35 + Math.random() * .6, life = 1.4 + Math.random() * .8;
        add(lineCube, i % 3 ? 0xa9a396 : 0x8b867a, life, (m, k) => {
          const t = k * life;
          m.position.copy(from).addScaledVector(v, Math.min(t, 1));
          m.position.y = Math.max(size / 2, from.y + v.y * t - 11 * t * t);
          m.rotation.set(i + Math.min(t, 1) * 4, i * 2, Math.min(t, 1) * 3);
          m.scale.setScalar(size);
          m.material.opacity = Math.min(1, (1 - k) * 3);
        });
        if (i % 3 === 0) add(ballGeo, 0xc4beb0, 1.5, (m, k) => { m.position.copy(from); m.scale.setScalar(.6 + k * 1.6); m.material.opacity = .4 * (1 - k); });
      }
    },
    splat(at) {
      for (let i = 0; i < 9; i++) {
        const v = new THREE.Vector3(Math.random() - .5, Math.random() * .9, Math.random() - .5).multiplyScalar(2.4);
        const size = .04 + Math.random() * .07;
        add(ballGeo, i % 4 ? 0xc81e12 : 0x5f9a2c, .5, (m, k) => {
          m.position.copy(at).addScaledVector(v, k * .5);
          m.position.y -= k * k * .6;
          m.scale.setScalar(size * (1 - k * .5));
        });
      }
    },
    update(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const e = list[i];
        e.age += dt;
        if (e.age >= e.life) {
          scene.remove(e.mesh);
          e.mesh.material.dispose();
          list.splice(i, 1);
        } else e.update(e.mesh, e.age / e.life);
      }
    },
  };
}

// ---------- Sons synthétisés ----------
export function createSounds(listener, scene) {
  const ctx = listener.context;
  // Bruit filtré qui décroît, avec un coup grave dessous.
  const noise = (seconds, decay, smooth, thump, gain) => {
    const n = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sampleRate;
      low += (Math.random() * 2 - 1 - low) * smooth;
      d[i] = Math.tanh((low * 2 + Math.sin(2 * Math.PI * thump * t * Math.exp(-t * 6))) * 1.5) * Math.exp(-t * decay) * gain;
    }
    return buf;
  };
  const beep = (f1, f2) => {
    const n = Math.floor(ctx.sampleRate * .16);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.sin(2 * Math.PI * (i < n / 2 ? f1 : f2) * i / ctx.sampleRate) * .25 * (1 - i / n);
    return buf;
  };
  const buffers = {
    pistol: noise(.25, 22, .6, 160, .6), rifle: noise(.18, 30, .7, 130, .5), shotgun: noise(.5, 10, .4, 90, .8),
    launcher: noise(.3, 14, .12, 110, .8), gun: noise(.12, 34, .55, 95, .55), boom: noise(1.6, 3, .1, 55, 1), splat: noise(.25, 16, .12, 90, .7), throw: noise(.14, 24, .05, 240, .3), pickup: beep(520, 780), siren: beep(660, 440), sniper: noise(.9, 6, .5, 75, .95), rpg: noise(.7, 6, .3, 70, .8), squash: noise(.3, 12, .08, 60, 1), clang: noise(.45, 9, .35, 75, .9), coin: beep(880, 1320), smack: noise(.28, 15, .55, 130, 1),
  };
  // Sons enregistrés (assets/sound) ; les sons synthétisés servent de secours.
  const gains = { pistol: 0.6, rifle: 0.55, shotgun: 0.7, boom: 0.6 };
  const starts = {}; // silence à sauter au début de chaque fichier
  const files = { pistol: 'glock', rifle: 'ak47', shotgun: 'shotgun', boom: 'explosion' };
  for (const [name, file] of Object.entries(files)) {
    new THREE.AudioLoader().load(`/sound/${file}.mp3`, (buf) => {
      const first = buf.getChannelData(0).findIndex((v) => Math.abs(v) > 0.05);
      starts[name] = Math.max(0, first / buf.sampleRate - 0.003);
      buffers[name] = buf;
    }, undefined, () => console.warn(`Son introuvable : ${file}.mp3`));
  }

  // pos = null : son du joueur lui-même, sinon son situé dans la map.
  function play(name, pos, setup) {
    const a = pos ? new THREE.PositionalAudio(listener) : new THREE.Audio(listener);
    a.setBuffer(buffers[name]);
    a.offset = starts[name] ?? 0;
    if (name in starts) a.setVolume(gains[name]);
    let holder = null;
    if (pos) {
      holder = new THREE.Object3D();
      holder.position.copy(pos);
      holder.add(a);
      scene.add(holder);
      a.setRefDistance(name === 'boom' ? 10 : 6);
      // Place le son tout de suite : Three.js ne le fait qu'à l'image suivante, une fois le tir commencé.
      if (a.panner.positionX) ['x', 'y', 'z'].forEach((k) => { a.panner[`position${k.toUpperCase()}`].value = pos[k]; });
      else a.panner.setPosition(pos.x, pos.y, pos.z);
      a.onEnded = () => { a.isPlaying = false; scene.remove(holder); };
    }
    setup?.(a);
    a.play();
    return { a, holder };
  }

  // Rafale de l'AK : boucle entre deux coups du fichier tant que ça tire, puis fin de la rafale.
  const LOOP_START = 0.031, LOOP_END = 1.062, TAIL = 1.904; // secondes dans ak47.mp3
  const bursts = new Map(); // id du tireur -> rafale en cours

  // Battement des pales, en boucle.
  const chop = () => {
    const n = ctx.sampleRate, buf = ctx.createBuffer(1, n, n), d = buf.getChannelData(0);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n, beat = (t * 12) % 1;
      low += (Math.random() * 2 - 1 - low) * .09;
      d[i] = Math.tanh((low * 3 + Math.sin(2 * Math.PI * 48 * t)) * Math.exp(-beat * 4) * 1.4 + Math.sin(2 * Math.PI * 190 * t) * .05) * .7;
    }
    return buf;
  };

  // Petit moteur de voiture, en boucle.
  const motor = () => {
    const n = ctx.sampleRate, buf = ctx.createBuffer(1, n, n), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const t = i / n, saw = (f) => ((t * f) % 1) * 2 - 1;
      d[i] = Math.tanh(saw(40) * .5 + saw(80) * .35 + Math.sin(2 * Math.PI * 20 * t) * .5) * .4;
    }
    return buf;
  };
  // Présence inquiétante de l'amongus, en boucle.
  const stalk = () => {
    const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sampleRate, beat = t % .5;
      d[i] = Math.tanh(Math.sin(2 * Math.PI * 52 * t) * Math.exp(-beat * 9) * 2 + Math.sin(2 * Math.PI * (220 + 30 * Math.sin(2 * Math.PI * t)) * t) * .12) * .7;
    }
    return buf;
  };
  const loops = { rotor: chop, motor, stalk };

  return {
    loop(name, parent) {
      const a = new THREE.PositionalAudio(listener);
      a.setBuffer(buffers[name] ??= loops[name]());
      a.setLoop(true);
      a.setDistanceModel('linear');
      a.setRefDistance(8);
      a.setMaxDistance(80);
      a.setVolume(0);
      parent.add(a);
      a.play();
      return a;
    },
    here: (name) => { play(name, null); },
    at: (name, pos) => { play(name, pos); },
    // À appeler à chaque balle ; la rafale s'arrête seule quand les balles cessent.
    burst(id, pos) {
      if (!('rifle' in starts)) { play('rifle', pos); return; }
      let b = bursts.get(id);
      if (!b) {
        b = play('rifle', pos, (a) => { a.setLoop(true); a.setLoopStart(LOOP_START); a.setLoopEnd(LOOP_END); a.offset = LOOP_START; });
        bursts.set(id, b);
      }
      if (pos) b.holder.position.copy(pos);
      b.last = performance.now();
    },
    update() {
      for (const [id, b] of bursts) {
        // Les tirs des autres arrivent par le réseau, donc moins régulièrement.
        if (performance.now() - b.last < (b.holder ? 250 : 130)) continue;
        b.a.stop();
        if (b.holder) scene.remove(b.holder);
        bursts.delete(id);
        play('rifle', b.holder?.position ?? null, (a) => { a.offset = TAIL; });
      }
    },
  };
}

// ---------- Tache de tomate sur l'écran ----------
export function makeStain() {
  const c = document.createElement('canvas');
  c.width = c.height = 600;
  const g = c.getContext('2d');
  const rand = (a, b) => a + Math.random() * (b - a);
  const blob = (x, y, r, wobble) => {
    const n = 18, pts = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2, d = r * rand(1 - wobble, 1 + wobble);
      return [x + Math.cos(a) * d, y + Math.sin(a) * d];
    });
    g.beginPath();
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % n], mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      if (i) g.quadraticCurveTo(...p, ...mid); else g.moveTo(...mid);
    });
    const p = pts[0], q = pts[1];
    g.quadraticCurveTo(...p, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    g.fill();
  };
  g.fillStyle = '#b3160c';
  blob(300, 260, 175, .22);
  for (let i = 0; i < 16; i++) { // éclaboussures
    const a = rand(0, 7), d = rand(190, 275);
    blob(300 + Math.cos(a) * d, 260 + Math.sin(a) * d * .9, rand(6, 24), .2);
  }
  for (let i = 0; i < 5; i++) { // coulures
    const x = rand(180, 420), w = rand(8, 17), y = rand(470, 570);
    g.fillRect(x - w / 2, 300, w, y - 300);
    blob(x, y, w * .9, .1);
  }
  g.fillStyle = '#d63a24';
  blob(285, 245, 110, .28);
  g.fillStyle = '#f0cf7a';
  for (let i = 0; i < 14; i++) { // pépins
    g.beginPath(); g.ellipse(rand(200, 390), rand(170, 350), 8, 4, rand(0, 3), 0, 7); g.fill();
  }
  return c;
}
