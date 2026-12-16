// Pantin désarticulé : des points reliés par des os, qui pendent, tournoient et s'écrasent au sol.
import * as THREE from 'three';
import { floorAt, obstructed } from './map.js';

// Points : position de départ [droite, haut, arrière] et rayon
const POINTS = {
  hips: [0, 0.85, 0, 0.26], neck: [0, 1.35, 0, 0.24], head: [0, 1.68, 0, 0.26],
  elbowL: [-0.42, 1.2, 0, 0.1], handL: [-0.72, 1.05, 0, 0.11], elbowR: [0.42, 1.2, 0, 0.1], handR: [0.72, 1.05, 0, 0.11],
  kneeL: [-0.2, 0.45, 0, 0.12], footL: [-0.22, 0.1, 0, 0.12], kneeR: [0.2, 0.45, 0, 0.12], footR: [0.22, 0.1, 0, 0.12],
};
// Os dessinés : [de, à, épaisseur]
const BONES = [
  ['hips', 'neck', 0.27], ['neck', 'elbowL', 0.1], ['elbowL', 'handL', 0.09], ['neck', 'elbowR', 0.1], ['elbowR', 'handR', 0.09],
  ['hips', 'kneeL', 0.12], ['kneeL', 'footL', 0.1], ['hips', 'kneeR', 0.12], ['kneeR', 'footR', 0.1],
];
// Écarts minimaux, pour que le corps ne se replie pas sur lui-même
const APART = [['head', 'hips', 0.6], ['elbowL', 'elbowR', 0.5], ['kneeL', 'kneeR', 0.28], ['handL', 'hips', 0.35], ['handR', 'hips', 0.35], ['footL', 'neck', 0.7], ['footR', 'neck', 0.7]];
const STEP = 1 / 90;
const eyeGeo = new THREE.SphereGeometry(0.085, 14, 10), pupilGeo = new THREE.SphereGeometry(0.042, 10, 8);
const eyeMat = new THREE.MeshLambertMaterial({ color: 0xffffff }), pupilMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
const UP = new THREE.Vector3(0, 1, 0);

// root : le corps simulé par body.js, que le bassin suit.
export function makeRagdoll(scene, color, root, yaw) {
  const group = new THREE.Group(), material = new THREE.MeshLambertMaterial({ color });
  scene.add(group);
  const sin = Math.sin(yaw), cos = Math.cos(yaw), geos = [];
  const p = {};
  for (const [name, [x, y, z, r]] of Object.entries(POINTS)) {
    const pos = new THREE.Vector3(root.x + x * cos + z * sin, root.y + y, root.z - x * sin + z * cos);
    // Le haut du corps part plus vite que les pieds : le pantin tournoie.
    const lift = y - 0.85, wild = () => (Math.random() - 0.5) * 5;
    const v = new THREE.Vector3(root.vx * (1 + lift * 0.5) + wild(), root.vy + wild(), root.vz * (1 + lift * 0.5) + wild());
    p[name] = { pos, old: pos.clone().addScaledVector(v, -STEP), r };
  }
  const link = (a, b) => [p[a], p[b], p[a].pos.distanceTo(p[b].pos)];
  const links = [...BONES.map(([a, b]) => link(a, b)), link('neck', 'head')];
  const apart = APART.map(([a, b, d]) => [p[a], p[b], d]);
  const limbs = BONES.map(([a, b, r]) => {
    const geo = new THREE.CapsuleGeometry(r, p[a].pos.distanceTo(p[b].pos), 5, 12);
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    group.add(mesh);
    return [mesh, p[a], p[b]];
  });
  const headGeo = new THREE.SphereGeometry(0.28, 20, 14);
  geos.push(headGeo);
  const head = new THREE.Mesh(headGeo, material);
  head.castShadow = true;
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat), pupil = new THREE.Mesh(pupilGeo, pupilMat);
    eye.position.set(side * 0.12, 0.05, -0.23);
    pupil.position.set(side * 0.12, 0.05, -0.3);
    head.add(eye, pupil);
  }
  group.add(head);

  const d = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3(), basis = new THREE.Matrix4();
  let height = 0.85, rest = 0;
  const keep = (a, b, len) => { // remet deux points à la bonne distance
    d.subVectors(b.pos, a.pos);
    const l = d.length() || 1e-4;
    d.multiplyScalar((l - len) / l / 2);
    a.pos.add(d); b.pos.sub(d);
  };
  function step() {
    height += ((root.grounded ? 0.28 : 0.85) - height) * 0.12; // le bassin tombe au sol avec le corps
    for (const q of Object.values(p)) {
      d.subVectors(q.pos, q.old).multiplyScalar(0.995).clampLength(0, 0.35);
      q.old.copy(q.pos);
      q.pos.add(d);
      q.pos.y -= 20 * STEP * STEP;
    }
    for (let i = 0; i < 6; i++) {
      p.hips.pos.set(root.x, root.y + height, root.z);
      for (const [a, b, len] of links) keep(a, b, len);
      for (const [a, b, len] of apart) if (a.pos.distanceTo(b.pos) < len) keep(a, b, len);
    }
    for (const q of Object.values(p)) {
      if (q === p.hips) continue;
      if (obstructed(q.pos.x, q.pos.z, q.pos.y - 0.02, q.pos.y + 0.02)) { q.pos.x = q.old.x; q.pos.z = q.old.z; }
      const floor = floorAt(q.pos.x, q.pos.z, q.old.y + 0.1) + q.r;
      if (q.pos.y < floor) { // frottement au sol
        q.pos.y = floor;
        q.old.x += (q.pos.x - q.old.x) * 0.4;
        q.old.z += (q.pos.z - q.old.z) * 0.4;
      }
    }
  }
  return {
    group, root,
    head: p.head.pos,
    update(dt) {
      for (rest += dt; rest >= STEP; rest -= STEP) step();
      for (const [mesh, a, b] of limbs) {
        mesh.position.lerpVectors(a.pos, b.pos, 0.5);
        mesh.quaternion.setFromUnitVectors(UP, d.subVectors(b.pos, a.pos).normalize());
      }
      // La tête suit le cou et regarde devant le buste.
      up.subVectors(p.head.pos, p.neck.pos).normalize();
      right.subVectors(p.elbowR.pos, p.elbowL.pos);
      right.addScaledVector(up, -right.dot(up)).normalize();
      back.crossVectors(right, up);
      head.position.copy(p.head.pos);
      head.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, back));
    },
    dispose() { scene.remove(group); material.dispose(); geos.forEach((g) => g.dispose()); },
  };
}
