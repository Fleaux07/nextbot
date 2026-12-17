// Patron du kebab et banana car (modèles assets/3d).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VENDOR } from './car.js';

const load = (name, done) => new GLTFLoader().load(`/3d/${name}.glb`, done, undefined, (e) => console.warn(`Modèle introuvable : ${name}`, e));
const lambert = (m, o) => new THREE.MeshLambertMaterial({ color: m.color, map: m.map, ...o });

// ---------- Le patron ----------
export function createVendor(scene) {
  const group = new THREE.Group();
  group.position.set(VENDOR.x, VENDOR.y, VENDOR.z); // regarde vers +z, donc vers la salle
  scene.add(group);
  let mixer = null;
  load('man1', ({ scene: man, animations }) => {
    man.traverse((o) => {
      if (!o.isMesh) return;
      const { color } = o.material;
      o.material = lambert(o.material, { emissive: color.clone().multiplyScalar(0.35) });
      o.frustumCulled = false; // l'animation déborde de la boîte de départ
    });
    group.add(man);
    mixer = new THREE.AnimationMixer(man);
    mixer.clipAction(animations.find((a) => a.name.endsWith('Man_Idle'))).play();
    mixer.update(0);
    man.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(man).getSize(new THREE.Vector3());
    man.scale.setScalar(1.85 / size.y);
  });
  return { update: (dt) => mixer?.update(dt) };
}

// ---------- Banana car ----------
const SCALE = 0.0065, GROUND = 204.8;
let banana = null;
const waiting = [];
load('bananacar', ({ scene }) => {
  const root = new THREE.Group();
  root.rotation.y = Math.PI; // l'avant du modèle est vers +z
  root.scale.setScalar(SCALE);
  root.position.y = GROUND * SCALE;
  for (const o of [...scene.children]) {
    o.material = lambert(o.material, o.material.name === 'banana_glass' ? { transparent: true, opacity: 0.35, depthWrite: false } : {});
    const wheel = /^tire(_[23])?$/.exec(o.name);
    if (!wheel) { root.add(o); continue; }
    // Chaque roue tourne autour de son centre ; celles de l'avant pivotent aussi avec le volant.
    o.geometry.computeBoundingBox();
    const c = o.geometry.boundingBox.getCenter(new THREE.Vector3());
    o.position.copy(c).negate();
    const spin = new THREE.Group(), steer = new THREE.Group();
    spin.name = 'spin';
    steer.name = c.z > 0 ? 'steer' : 'rear';
    steer.position.copy(c);
    spin.add(o); steer.add(spin); root.add(steer);
  }
  banana = root;
  waiting.splice(0).forEach((f) => f());
});

export function makeCar() {
  const group = new THREE.Group(), wheels = [], front = [];
  const fill = () => {
    const car = banana.clone();
    car.traverse((o) => { if (o.name === 'spin') wheels.push(o); if (o.name === 'steer') front.push(o); });
    group.add(car);
  };
  if (banana) fill(); else waiting.push(fill);
  return {
    group,
    animate(v, steer, dt) {
      for (const w of wheels) w.rotation.x += (v / (w.parent.name === 'rear' ? 0.77 : 0.53)) * dt;
      for (const f of front) f.rotation.y = -steer * 0.5;
    },
  };
}

// ---------- Bottes boostées ----------
let boots = null;
const barefoot = []; // joueurs arrivés avant la fin du chargement
load('boots', ({ scene }) => {
  scene.traverse((o) => { if (o.isMesh) { o.material = lambert(o.material); o.castShadow = true; } });
  scene.rotation.y = Math.PI; // la pointe du modèle est vers +z
  scene.position.z = 0.03;
  boots = scene;
  barefoot.splice(0).forEach((group) => group.add(boots.clone()));
});

// La paire, posée au sol, aux dimensions d'un joueur.
export function makeBoots() {
  const group = new THREE.Group();
  if (boots) group.add(boots.clone()); else barefoot.push(group);
  return group;
}

// ---------- Amongus ----------
const HUNTER_H = 3;
let hunter = null, portrait = '';
const summoned = [];
load('amongus', ({ scene }) => {
  scene.traverse((o) => { if (o.isMesh) { o.material = lambert(o.material); o.castShadow = true; } });
  const box = new THREE.Box3().setFromObject(scene), k = HUNTER_H / (box.max.y - box.min.y);
  scene.scale.multiplyScalar(k);
  scene.position.multiplyScalar(k);
  scene.position.y -= box.min.y * k;
  hunter = scene;
  summoned.splice(0).forEach((group) => group.add(hunter.clone()));
  portrait = photo(hunter.clone(), new THREE.Vector3(0.6, 2, -4.6), new THREE.Vector3(0, HUNTER_H / 2, 0));
});
// Image d'un modèle, prise depuis eye en visant target.
function photo(model, eye, target) {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setSize(512, 512);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100), light = new THREE.DirectionalLight(0xffffff, 2.5);
  scene.add(model, light, new THREE.HemisphereLight(0xffffff, 0x553333, 1.8));
  light.position.set(eye.x + 2, eye.y + 4, eye.z);
  camera.position.copy(eye);
  camera.lookAt(target);
  r.render(scene, camera);
  const url = r.domElement.toDataURL();
  r.dispose();
  r.forceContextLoss();
  return url;
}
// Image d'un objet entier, vu depuis la direction from ; null si son modèle n'est pas encore chargé.
export function snapshot(model, from) {
  const ball = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
  if (!(ball.radius > 0)) return null;
  return photo(model, new THREE.Vector3(...from).setLength(ball.radius * 2.7).add(ball.center), ball.center);
}
export const hunterPortrait = () => portrait;
export function makeHunter() {
  const group = new THREE.Group();
  if (hunter) group.add(hunter.clone()); else summoned.push(group);
  return group;
}

// ---------- Avion et caisse larguée ----------
let airplane = null;
load('plane', ({ scene }) => {
  scene.traverse((o) => { if (o.isMesh) o.material = lambert(o.material); });
  scene.scale.setScalar(5);
  scene.rotation.y = -Math.PI / 2; // dans le fichier, le nez est vers +x
  airplane = scene;
});
// L'avant de l'avion est vers +z, pour lookAt.
export const makePlane = () => new THREE.Group().add(airplane?.clone() ?? new THREE.Group());

const canopyGeo = new THREE.SphereGeometry(1.7, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), canopyMat = new THREE.MeshLambertMaterial({ color: 0xe0482e, side: THREE.DoubleSide });
const ropeGeo = new THREE.CylinderGeometry(0.015, 0.015, 2.2), ropeMat = new THREE.MeshBasicMaterial({ color: 0xdddddd });
const beamGeo = new THREE.CylinderGeometry(0.35, 0.35, 60, 12, 1, true);
const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd21f, transparent: true, opacity: 0.28, depthWrite: false, fog: false, side: THREE.DoubleSide });
// Sniper sous son parachute, avec une colonne de lumière pour le repérer de loin.
export function makeDrop(gun) {
  const group = new THREE.Group(), chute = new THREE.Group(), canopy = new THREE.Mesh(canopyGeo, canopyMat), beam = new THREE.Mesh(beamGeo, beamMat);
  canopy.position.y = 1.9;
  chute.add(canopy);
  for (const [x, z] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const rope = new THREE.Mesh(ropeGeo, ropeMat);
    rope.position.set(x * 0.7, 2, z * 0.7);
    rope.rotation.set(z * 0.6, 0, -x * 0.6);
    chute.add(rope);
  }
  gun.scale.setScalar(2.2);
  gun.position.y = 0.9;
  beam.position.y = 30;
  group.add(chute, gun, beam);
  return { group, chute, gun };
}
