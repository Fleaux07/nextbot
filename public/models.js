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
