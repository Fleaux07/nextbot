// Modèle 3D de l'hélicoptère (le nez pointe vers -z, l'origine est au niveau des roues, sous le rotor).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const SCALE = 0.26, BOTTOM = 5.7, AXIS = 1.55; // taille, bas des roues et axe du rotor dans helicopter.glb
const BLADES = 10.9 * SCALE; // au-dessus de cette hauteur, ce sont les pales

// Garde les triangles d'une géométrie (non indexée) qui sont, ou non, des pales.
function pick(geo, blades) {
  const out = new THREE.BufferGeometry(), y = geo.attributes.position;
  const kept = [];
  for (let i = 0; i < y.count; i += 3)
    if ((Math.min(y.getY(i), y.getY(i + 1), y.getY(i + 2)) > BLADES) === blades) kept.push(i, i + 1, i + 2);
  for (const name of ['position', 'normal']) {
    const a = geo.attributes[name];
    out.setAttribute(name, new THREE.Float32BufferAttribute(kept.flatMap((i) => [a.getX(i), a.getY(i), a.getZ(i)]), 3));
  }
  return kept.length ? out : null;
}

export function makeHelicopter() {
  const group = new THREE.Group(), body = new THREE.Group(), rotor = new THREE.Group();
  body.rotation.order = 'YXZ';
  group.add(body);
  body.add(rotor);

  new GLTFLoader().load('/3d/helicopter.glb', ({ scene }) => {
    scene.updateMatrixWorld(true);
    const place = new THREE.Matrix4().makeScale(SCALE, SCALE, SCALE)
      .multiply(new THREE.Matrix4().makeTranslation(0, BOTTOM, AXIS))
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld).applyMatrix4(place);
      const mat = new THREE.MeshLambertMaterial({ color: o.material.color });
      for (const blades of [false, true]) {
        const part = pick(geo, blades);
        if (part) (blades ? rotor : body).add(new THREE.Mesh(part, mat));
      }
    });
  }, undefined, (e) => console.warn('Modèle de l’hélicoptère introuvable', e));

  // Mitrailleuse sous le nez (le modèle n'en a pas)
  const dark = new THREE.MeshLambertMaterial({ color: 0x23272b }), steel = new THREE.MeshLambertMaterial({ color: 0x7c828b });
  const mount = new THREE.Mesh(new THREE.BoxGeometry(.3, .3, .6), dark);
  mount.position.set(0, .72, -2.7);
  const barrels = new THREE.Group();
  barrels.position.set(0, .68, -3.2);
  const barrel = new THREE.CylinderGeometry(.025, .025, .9, 10).rotateX(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(barrel, steel);
    m.position.set(Math.cos(i * Math.PI / 3) * .07, Math.sin(i * Math.PI / 3) * .07, 0);
    barrels.add(m);
  }
  body.add(mount, barrels);

  // Ombre ronde projetée au sol, pour juger la hauteur
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(2.4, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: .3, depthWrite: false }));

  return { group, body, rotor, barrels, shadow, spin: 0 };
}
