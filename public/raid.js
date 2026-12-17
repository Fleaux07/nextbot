// Tir depuis les airs côté affichage : caméra au-dessus de la map, un point par joueur et un viseur au sol.
import * as THREE from 'three';
import { SIZE_X, SIZE_Z, solid } from './map.js';
import { RAID } from './events.js';

const FOV = 50, TOP = 40; // TOP : rien de plus haut que ça sur la map
const CLIMB = 900; // ms pour monter dans le ciel

// Point de couleur avec le pseudo dessous, toujours à la même taille à l'écran et visible à travers les toits.
function makeDot(name, color) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.lineWidth = 7; g.strokeStyle = '#fff'; g.fillStyle = color;
  g.beginPath(); g.arc(256, 64, 20, 0, 7); g.fill(); g.stroke();
  g.font = '700 34px system-ui, sans-serif'; g.textAlign = 'center';
  g.lineWidth = 8; g.strokeStyle = '#000'; g.fillStyle = '#fff'; g.lineJoin = 'round';
  g.strokeText(name, 256, 120, 490); g.fillText(name, 256, 120, 490);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map, sizeAttenuation: false, depthTest: false, fog: false }));
  dot.scale.set(0.36, 0.09, 1);
  dot.renderOrder = 20;
  return dot;
}

export function createSky({ scene, camera }) {
  const dots = new Map(); // id -> point
  const ring = new THREE.Mesh(new THREE.RingGeometry(RAID.radius - 0.5, RAID.radius, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xff2a1a, depthTest: false, transparent: true, fog: false }));
  ring.add(new THREE.Mesh(new THREE.CircleGeometry(0.6, 16).rotateX(-Math.PI / 2), ring.material));
  ring.renderOrder = ring.children[0].renderOrder = 19;
  ring.visible = false;
  scene.add(ring);
  const mouse = new THREE.Vector2(), way = new THREE.Vector3(), from = new THREE.Vector3();
  let start = 0;

  const drop = (id) => {
    const { material } = dots.get(id);
    scene.remove(dots.get(id));
    material.map.dispose();
    material.dispose();
    dots.delete(id);
  };

  return {
    start(now, at) {
      start = now;
      from.set(at.x, at.y + 1.65, at.z);
      mouse.set(0, 0);
    },
    stop() {
      ring.visible = false;
      for (const id of [...dots.keys()]) drop(id);
    },
    point(x, y) { mouse.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2); },

    // Endroit visé par la souris : le premier toit, mur ou sol rencontré.
    aim() {
      camera.updateMatrixWorld();
      way.set(mouse.x, mouse.y, 0.5).unproject(camera).sub(camera.position).normalize();
      const p = camera.position.clone();
      if (p.y > TOP) p.addScaledVector(way, (p.y - TOP) / -way.y);
      while (p.y > 0 && !solid(p.x, p.y, p.z)) p.addScaledVector(way, 0.25);
      return p;
    },

    // targets : [{ id, name, color, at }], les joueurs à montrer.
    update(now, targets, armed) {
      const half = Math.tan((FOV * Math.PI) / 360), high = (Math.max(SIZE_Z, SIZE_X / camera.aspect) / 2 / half) * 1.06;
      const t = Math.min(1, (now - start) / CLIMB), k = t * t * (3 - 2 * t);
      camera.fov = FOV;
      camera.far = high * 2;
      camera.updateProjectionMatrix();
      scene.fog.near = high * 2; scene.fog.far = high * 3;
      camera.position.set(SIZE_X / 2, high, SIZE_Z / 2).lerp(from, 1 - k);
      camera.rotation.set(-Math.PI / 2, 0, 0);

      const ids = new Set(targets.map((o) => o.id));
      for (const id of [...dots.keys()]) if (!ids.has(id)) drop(id);
      for (const o of targets) {
        let dot = dots.get(o.id);
        if (!dot) { dot = makeDot(o.name, o.color); dots.set(o.id, dot); scene.add(dot); }
        dot.position.copy(o.at).y += 1;
      }
      ring.visible = armed && t === 1;
      if (ring.visible) { ring.position.copy(this.aim()); ring.position.y += 0.3; }
    },
  };
}
