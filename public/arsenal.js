// Côté visuel et sonore des armes : modèles 3D, traînées de balles, explosions, barres de vie.
import * as THREE from 'three';
import { center, heightAt } from './map.js';
import { SPOTS } from './weapons.js';

// ---------- Modèles (le canon pointe vers -z) ----------
const mats = {
  dark: new THREE.MeshLambertMaterial({ color: 0x2b2e33 }),
  steel: new THREE.MeshLambertMaterial({ color: 0x7c828b }),
  wood: new THREE.MeshLambertMaterial({ color: 0x8a5128 }),
  green: new THREE.MeshLambertMaterial({ color: 0x4d6334 }),
};
const box = (mat, w, h, d, x, y, z, rx = 0) => ({ geo: new THREE.BoxGeometry(w, h, d), mat, pos: [x, y, z], rx });
const tube = (mat, r, len, x, y, z) => ({ geo: new THREE.CylinderGeometry(r, r, len, 16), mat, pos: [x, y, z], rx: Math.PI / 2 });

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
};
export function makeWeapon(type) {
  const group = new THREE.Group();
  for (const p of PARTS[type]) {
    const mesh = new THREE.Mesh(p.geo, mats[p.mat]);
    mesh.position.set(...p.pos);
    mesh.rotation.x = p.rx;
    group.add(mesh);
  }
  return group;
}

// ---------- Armes posées dans la map ----------
export function createPickups(scene) {
  const ringGeo = new THREE.RingGeometry(.7, .85, 32).rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd21f });
  const items = SPOTS.map(([type, cx, cz]) => {
    const spot = new THREE.Group();
    const gun = makeWeapon(type);
    gun.scale.setScalar(2.2);
    spot.add(gun, new THREE.Mesh(ringGeo, ringMat));
    spot.children[1].position.y = .03;
    spot.position.set(center(cx), heightAt(cx, cz), center(cz));
    scene.add(spot);
    return { spot, gun };
  });
  return {
    sync: (flags) => flags.forEach((on, i) => { items[i].spot.visible = !!on; }),
    update(now) {
      for (const { gun } of items) {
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
    launcher: noise(.3, 14, .12, 110, .8), boom: noise(1.6, 3, .1, 55, 1), pickup: beep(520, 780), empty: beep(140, 120),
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

  return {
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
