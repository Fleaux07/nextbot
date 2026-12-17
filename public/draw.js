// Outils de dessin : textures peintes sur un canvas et boîtes regroupées.
import * as THREE from 'three';

export function canvasTexture(size, draw, repeatX = 1, repeatY = 1) {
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
export function speckle(g, s, base, n, alpha) {
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * alpha})`;
    g.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
}

// Cache ou remontre la boîte n° i d'un objet fait par mergeBoxes (24 sommets de côtés, puis 6 dessus et 6 dessous).
export function hideBox(mesh, i, hidden) {
  const at = mesh.geometry.attributes.position, full = (mesh.userData.full ??= at.array.slice()), n = at.count / 36;
  for (const [start, size] of [[i * 24, 24], [n * 24 + i * 6, 6], [n * 30 + i * 6, 6]]) {
    if (hidden) at.array.fill(0, start * 3, (start + size) * 3);
    else at.array.set(full.subarray(start * 3, (start + size) * 3), start * 3);
  }
  at.needsUpdate = true;
}

// Regroupe des boîtes en un seul objet, texture à l'échelle du monde. materials = [côtés, dessus, dessous]
export function mergeBoxes(scene, boxes, materials) {
  const geo = new THREE.BufferGeometry(), pos = [], nor = [], uv = [];
  const face = (n, pts) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const [x, y, z] = pts[i];
      pos.push(x, y, z); nor.push(...n);
      uv.push(...(n[1] ? [x, z] : n[0] ? [z, y] : [x, y]));
    }
  };
  const sides = ({ x0, x1, y0, y1, z0, z1 }) => {
    face([1, 0, 0], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]);
    face([-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
    face([0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
    face([0, 0, -1], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]);
  };
  const top = ({ x0, x1, y1, z0, z1 }) => face([0, 1, 0], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]);
  const bottom = ({ x0, x1, y0, z0, z1 }) => face([0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
  [sides, top, bottom].forEach((draw, i) => {
    const start = pos.length / 3;
    boxes.forEach(draw);
    geo.addGroup(start, pos.length / 3 - start, i);
  });
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(geo, materials);
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}
