// La nuke côté affichage : cinématique vue du ciel, map rasée, débris et reconstruction animée.
import * as THREE from 'three';
import { BREAKABLE, BUILDING, BUILDING_H, CELL, COLS, CRATE_H, GRID, HEAP_H, KEBAB, SIZE_X, SIZE_Z, WALL_H, broken, cellAt, center, razed, setRazed } from './map.js';
import { NUKE } from './events.js';

const MID = { x: SIZE_X / 2, z: SIZE_Z / 2 };
const SHOCK = 62; // vitesse de l'onde de choc (m/s)
const FALL = 0.6, GROW = 1.1; // secondes : mur qui s'effondre, mur qui repousse
const BROWN = new THREE.Color(1.2, 0.68, 0.58), CLEAN = new THREE.Color(1, 1, 1); // teinte du sol
const rand = (a, b) => a + Math.random() * (b - a);
const cx = (cell) => center(cell % COLS), cz = (cell) => center(Math.floor(cell / COLS));
const reach = (x, z) => Math.hypot(x - MID.x, z - MID.z) / SHOCK; // secondes avant que l'onde arrive

// Bloc de béton cassé : un cube aux coins irréguliers.
function chunkGeometry() {
  const geo = new THREE.BoxGeometry(1, 1, 1), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], n = (x > 0) + 2 * (y > 0) + 4 * (z > 0);
    const off = (k) => Math.sin(n * 12.9 + k * 7.3) * 0.16;
    p.setXYZ(i, x + off(1), y + off(2), z + off(3));
  }
  geo.computeVertexNormals();
  return geo;
}

export function makeBomb() {
  const group = new THREE.Group(), body = new THREE.MeshLambertMaterial({ color: 0x3f4a3a }), band = new THREE.MeshLambertMaterial({ color: 0xf5c518 });
  const hull = new THREE.Mesh(new THREE.CapsuleGeometry(2.4, 7, 8, 18), body);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.46, 2.46, 0.8, 18), band);
  stripe.position.y = -2;
  group.add(hull, stripe);
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.6, 2.6), body);
    fin.position.set(Math.sin(i * Math.PI / 2) * 2.2, 6, Math.cos(i * Math.PI / 2) * 2.2);
    fin.rotation.y = i * Math.PI / 2;
    group.add(fin);
  }
  return group;
}

// tower, shop : immeuble et kebab ; walls, crates : { mesh, index } de game.js ; onStrike : flash et son.
export function createDestruction({ scene, camera, sun, ground, tower, shop, walls, crates, effects, onStrike }) {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), spin = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), axis = new THREE.Vector3(1, 0.4, 0.7).normalize();

  // ---------- Débris ----------
  const chunks = []; // { at, from, quat, size, color, k, to, wait, arc, time }
  const ofCell = new Map(); // numéro de case -> ses débris
  const ofPlot = { tower: [], shop: [] };
  function chunk(list, at, from, size, color, flat = false) {
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(flat ? rand(-0.12, 0.12) : rand(-0.5, 0.5), rand(0, 7), flat ? rand(-0.12, 0.12) : rand(-0.5, 0.5)));
    const c = { i: chunks.length, at, from, quat, size, color: new THREE.Color(color).multiplyScalar(rand(0.75, 1.1)), k: 0, to: 0, wait: 0, arc: rand(3, 9), time: rand(0.8, 1.5) };
    chunks.push(c);
    list.push(c);
  }
  for (const cell of BREAKABLE) {
    const list = [], x = cx(cell), z = cz(cell), wood = GRID[Math.floor(cell / COLS)][cell % COLS] === 'c';
    for (let i = 0; i < (wood ? 2 : 4); i++) {
      const s = rand(0.5, wood ? 0.9 : 1.5), h = rand(0.15, 0.4); // plats : on marche à travers
      chunk(list, new THREE.Vector3(x + rand(-2.2, 2.2), h * 0.35, z + rand(-2.2, 2.2)),
        new THREE.Vector3(x, (wood ? CRATE_H : WALL_H) / 2, z), new THREE.Vector3(s, h, s * rand(0.5, 1)), wood ? 0x9a6128 : 0xa9a396, true);
    }
    ofCell.set(cell, list);
  }
  const rubbleColors = [0x9c5f49, 0x8f8a80, 0xb5ab98, 0x7c4a39, 0x6b6a67];
  setRazed(true); // pour savoir où sont les tas de débris
  GRID.forEach((row, rz) => [...row].forEach((c, rx) => {
    const x = center(rx), z = center(rz);
    if ('Bis'.includes(c)) {
      const from = () => new THREE.Vector3(x, rand(2, BUILDING_H), z), color = () => rubbleColors[Math.floor(rand(0, 5))];
      const heap = cellAt(rx, rz) === 'd';
      if (heap) { // tas solide : même hauteur que dans map.js
        for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
          chunk(ofPlot.tower, new THREE.Vector3(x + dx * 1.05, HEAP_H * 0.42, z + dz * 1.05), from(), new THREE.Vector3(2.2, HEAP_H, 2.2), color(), true);
        for (let i = 0; i < 4; i++) { const s = rand(0.6, 1.5); chunk(ofPlot.tower, new THREE.Vector3(x + rand(-1.7, 1.7), HEAP_H + rand(-0.2, 0.25), z + rand(-1.7, 1.7)), from(), new THREE.Vector3(s, s * 0.5, s), color()); }
        if ((rx + rz) % 4 === 0) { // pan de mur encore debout, de travers
          const h = rand(2.5, 5);
          chunk(ofPlot.tower, new THREE.Vector3(x, HEAP_H + h / 2 - 0.5, z), from(), new THREE.Vector3(rand(0.8, 2.6), h, 0.5), 0x9c5f49, true);
        }
      } else for (let i = 0; i < 4; i++) {
        const s = rand(0.5, 1.6), h = rand(0.15, 0.4);
        chunk(ofPlot.tower, new THREE.Vector3(x + rand(-2, 2), h * 0.35, z + rand(-2, 2)), from(), new THREE.Vector3(s, h, s * rand(0.5, 1)), color(), true);
      }
    }
    // Rien tout autour du patron du kebab, qui a survécu.
    if (c === 'K') for (let i = 0; i < 4; i++) {
      const s = rand(0.4, 1.3), h = rand(0.12, 0.35);
      chunk(ofPlot.shop, new THREE.Vector3(x + rand(-2, 2), h * 0.35, z + rand(-2, 2)), new THREE.Vector3(x, 3, z), new THREE.Vector3(s, h, s * 0.7), [0xd98a90, 0xf0501c, 0xcfc4b0, 0x5a5048][i], true);
    }
  }));
  setRazed(false);
  const debris = new THREE.InstancedMesh(chunkGeometry(), new THREE.MeshLambertMaterial(), chunks.length);
  debris.frustumCulled = false;
  debris.castShadow = debris.receiveShadow = true;
  for (const c of chunks) { debris.setColorAt(c.i, c.color); debris.setMatrixAt(c.i, m4.makeScale(0, 0, 0)); }
  debris.visible = false;
  scene.add(debris);

  function place(c) {
    if (c.k <= 0) m4.makeScale(0, 0, 0);
    else {
      v.lerpVectors(c.from, c.at, c.k);
      v.y += c.arc * Math.sin(Math.PI * c.k);
      q.copy(c.quat).multiply(spin.setFromAxisAngle(axis, (1 - c.k) * 7));
      m4.compose(v, q, s3.copy(c.size).multiplyScalar(Math.min(1, c.k * 5)));
    }
    debris.setMatrixAt(c.i, m4);
  }
  const flying = new Set(); // débris en mouvement
  function toss(list, to, wait, snap) {
    for (const c of list) {
      c.to = to;
      if (snap) { c.k = to; place(c); flying.delete(c); } else { c.wait = wait + (to ? rand(0, 0.25) : 0); flying.add(c); }
    }
    debris.visible = true;
    debris.instanceMatrix.needsUpdate = true;
  }

  // ---------- Murs et caisses ----------
  const moving = new Map(); // numéro de case -> { k, to, wait, time } : k = hauteur affichée, de 0 à 1
  function setBlock(cell, k) {
    const wall = walls.index.has(cell), { mesh, index } = wall ? walls : crates, w = k ? 1 : 0;
    mesh.setMatrixAt(index.get(cell), m4.makeScale(w, k, w).setPosition(cx(cell), (k * (wall ? WALL_H : CRATE_H)) / 2, cz(cell)));
    mesh.instanceMatrix.needsUpdate = true;
  }

  // ---------- Immeuble et kebab : ils s'enfoncent dans le sol, puis en ressortent ----------
  const plots = [
    { group: tower, list: ofPlot.tower, depth: BUILDING_H + 8, fall: 2.6, grow: 5.5, x: (BUILDING.x0 + BUILDING.x1) / 2, z: (BUILDING.z0 + BUILDING.z1) / 2, r: 20 },
    { group: shop, list: ofPlot.shop, depth: 9, fall: 1, grow: 3.5, x: KEBAB.x + 12, z: KEBAB.z + 9, r: 12 },
  ];
  for (const p of plots) Object.assign(p, { k: 0, to: 0, wait: 0, dust: 0 }); // k = 1 : complètement enfoui
  function movePlot(p, dt) {
    if (p.k === p.to) return false;
    if ((p.wait -= dt) > 0) return true;
    p.k = p.to ? Math.min(1, p.k + dt / p.fall) : Math.max(0, p.k - dt / p.grow);
    const shake = p.k === p.to ? 0 : 0.35;
    p.group.position.set(rand(-shake, shake), -p.depth * (p.to ? p.k * p.k : p.k * p.k * (3 - 2 * p.k)), rand(-shake, shake));
    p.group.visible = p.k < 1 || p.depth < 1;
    if ((p.dust -= dt) < 0) {
      p.dust = 0.09;
      const a = rand(0, 7);
      effects.dust(p.x + Math.cos(a) * p.r, p.z + Math.sin(a) * p.r, p.to ? 9 : 5);
    }
    return true;
  }

  // ---------- Cinématique ----------
  const bomb = makeBomb();
  bomb.visible = false;
  // Sol autour de la map, visible seulement du ciel.
  const plain = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x57604a }));
  plain.position.set(MID.x, -0.4, MID.z);
  plain.visible = false;
  scene.add(bomb, plain);
  let show = null; // { start, struck }
  const day = { near: scene.fog.near, far: scene.fog.far };
  function endShow() {
    show = null;
    bomb.visible = plain.visible = false;
    Object.assign(scene.fog, day);
    camera.far = 200;
    camera.fov = 0; // game.js remet le champ de vision habituel
    document.body.classList.remove('cine');
  }

  let shadowIn = 0, tint = 0;
  const self = {
    get watching() { return !!show; },
    start(now) {
      show = { start: now, struck: 0 };
      bomb.visible = plain.visible = true;
      document.body.classList.add('cine');
    },
    stop() { if (show) endShow(); },
    outskirts(on) { plain.visible = on; }, // sol autour de la map, pour les autres vues du ciel

    // Nouvel état envoyé par le serveur. Renvoie ce qui vient de se passer : 'razed', 'raised' ou null.
    sync(list, flat) {
      const now = new Set(list), was = razed, fresh = list.filter((cell) => !broken.has(cell));
      const blast = flat && !was && !!show; // vu en direct, sinon (arrivée en cours de partie) tout est déjà à terre
      const quiet = !blast && fresh.length > 20;
      for (const cell of [...broken]) if (!now.has(cell)) {
        broken.delete(cell);
        moving.set(cell, { k: 0, to: 1, wait: 0.25, time: ofCell.get(cell)[0].k ? GROW : 0.6 });
        toss(ofCell.get(cell).filter((c) => c.k), 0, 0);
      }
      for (const cell of fresh) {
        broken.add(cell);
        const wait = reach(cx(cell), cz(cell));
        if (blast) moving.set(cell, { k: 1, to: 0, wait, time: FALL });
        else { moving.delete(cell); setBlock(cell, 0); if (!quiet) effects.rubble(cx(cell), cz(cell), WALL_H); }
      }
      if (flat && !was) for (const cell of list) toss(ofCell.get(cell), 1, reach(cx(cell), cz(cell)), !blast);
      if (flat === was) return null;
      setRazed(flat);
      for (const p of plots) {
        Object.assign(p, { to: flat ? 1 : 0, wait: flat ? 0.3 + Math.max(0, reach(p.x, p.z)) : 0 });
        if (flat && !blast) { p.k = 1; p.group.position.set(0, -p.depth, 0); p.group.visible = false; }
        if (!flat) p.group.visible = true;
        toss(p.list, flat ? 1 : 0, flat ? p.wait + 0.5 : 0.2, flat && !blast);
      }
      if (blast) {
        show.struck = performance.now();
        bomb.visible = false;
        effects.nuke(MID.x, MID.z, 1.5, SHOCK);
        onStrike();
      }
      shadowIn = 0;
      return flat ? 'razed' : 'raised';
    },

    update(dt) {
      let busy = false;
      for (const [cell, w] of moving) {
        busy = true;
        if ((w.wait -= dt) > 0) continue;
        w.k = w.to ? Math.min(1, w.k + dt / w.time) : Math.max(0, w.k - dt / w.time);
        setBlock(cell, w.to ? 1 - (1 - w.k) ** 2 : w.k);
        if (w.k !== w.to) continue;
        moving.delete(cell);
        if (Math.random() < 0.25) effects.dust(cx(cell), cz(cell), 3);
      }
      for (const c of flying) {
        if ((c.wait -= dt) > 0) continue;
        c.k = c.to ? Math.min(1, c.k + dt / c.time) : Math.max(0, c.k - dt / c.time);
        place(c);
        if (c.k === c.to) flying.delete(c);
      }
      if (flying.size) { busy = true; debris.instanceMatrix.needsUpdate = true; }
      for (const p of plots) busy = movePlot(p, dt) || busy;
      if (!busy && !razed && debris.visible) debris.visible = false;

      // Le sol brûlé devient marron, puis reverdit pendant la reconstruction.
      const goal = razed ? 1 : 0;
      if (tint !== goal) {
        tint = goal ? Math.min(1, tint + dt / 2.5) : Math.max(0, tint - dt / 7);
        ground.material.color.lerpColors(CLEAN, BROWN, tint);
        plain.material.color.set(0x57604a).lerp(new THREE.Color(0x5a4632), tint);
      }
      // Les ombres de la map sont figées : on ne les recalcule que pendant les changements.
      if (busy) { if ((shadowIn -= dt) < 0) { shadowIn = 0.15; sun.shadow.needsUpdate = true; } self.late = true; }
      else if (self.late) { self.late = false; sun.shadow.needsUpdate = true; }
    },

    // Caméra dans le ciel, avec toute la map dans le champ. À appeler juste avant le rendu.
    film(now) {
      if (!show) return;
      const t = now - show.start;
      if (t > NUKE.scene) return endShow();
      const far = Math.max(310, 235 / (camera.aspect * 0.85)), a = 0.55 + t / 26000, since = (now - show.struck) / 1000;
      const jolt = show.struck ? 5 * Math.exp(-since * 1.3) : 0;
      camera.fov = 60; camera.far = 1400;
      camera.updateProjectionMatrix();
      scene.fog.near = 600; scene.fog.far = 1400;
      camera.position.set(MID.x + Math.sin(a) * far * 0.66 + rand(-jolt, jolt), far * 0.75 + rand(-jolt, jolt), MID.z + Math.cos(a) * far * 0.66);
      camera.lookAt(MID.x + Math.sin(a) * 22, 0, MID.z + Math.cos(a) * 22); // un peu vers nous, pour centrer la map
      const fall = Math.min(1, t / NUKE.impact);
      bomb.position.set(MID.x, 190 - (190 - BUILDING_H) * fall * fall, MID.z);
      bomb.rotation.y = t / 400;
    },
  };
  return self;
}
