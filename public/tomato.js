// Tomate lancée par les joueurs éliminés (modèle assets/3d/tomato.glb).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const RADIUS = 0.2;
// Simple boule rouge tant que le modèle n'est pas chargé.
let model = new THREE.Group().add(new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 12, 8), new THREE.MeshLambertMaterial({ color: 0xd8261a })));

new GLTFLoader().load('/3d/tomato.glb', ({ scene }) => {
  scene.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshLambertMaterial({ color: o.material.color }); });
  const box = new THREE.Box3().setFromObject(scene), size = box.getSize(new THREE.Vector3());
  const k = (RADIUS * 2) / Math.max(size.x, size.y, size.z);
  scene.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-k); // centrée, pour tourner sur elle-même
  scene.scale.setScalar(k);
  model = new THREE.Group().add(scene);
}, undefined, (e) => console.warn('Modèle de la tomate introuvable', e));

// Les copies partagent la géométrie et les couleurs du modèle.
export function makeTomato() {
  const tomato = model.clone();
  tomato.rotation.set(Math.random() * 6, Math.random() * 6, 0);
  tomato.userData.spin = true;
  return tomato;
}
