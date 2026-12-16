// Le kebab Anatole : façade, enseigne, terrasse et salle.
import * as THREE from 'three';
import { BOXES, KEBAB } from './map.js';
import { BENCHES, CHAIRS, SHOP } from './kebab-plan.js';
import { canvasTexture, mergeBoxes, speckle } from './draw.js';

const PINK = '#d98a90', ORANGE = 0xf0501c;
const FONT = '"Century Gothic", Futura, "Trebuchet MS", sans-serif', FAT = 'Impact, "Haettenschweiler", "Arial Narrow Bold", sans-serif';

// Petit chef avec sa broche, au centre (x, y), environ 2 x 2 unités.
function mascot(g, x, y, s, line, fill) {
  g.save();
  g.translate(x, y); g.scale(s, s);
  g.lineWidth = .07; g.strokeStyle = line; g.fillStyle = fill; g.lineJoin = g.lineCap = 'round';
  const shape = (f) => { g.beginPath(); f(); g.fill(); g.stroke(); };
  shape(() => g.ellipse(-.3, .72, .42, .26, 0, 0, 7)); // pieds
  shape(() => g.ellipse(-.3, .3, .36, .46, 0, 0, 7)); // corps
  shape(() => g.ellipse(-.3, -.28, .34, .28, 0, 0, 7)); // tête
  shape(() => { g.moveTo(-.6, -.45); g.lineTo(-.66, -.85); g.quadraticCurveTo(-.3, -1.15, .08, -.85); g.lineTo(.02, -.45); g.closePath(); }); // toque
  shape(() => g.ellipse(-.06, -.24, .13, .1, 0, 0, 7)); // nez
  g.beginPath(); g.arc(-.22, -.16, .16, .3, 2.2); g.stroke();
  g.fillStyle = line; g.beginPath(); g.arc(-.26, -.36, .045, 0, 7); g.fill();
  g.fillStyle = fill;
  shape(() => { g.moveTo(-.2, .2); g.lineTo(.75, -.06); g.lineTo(.78, .06); g.lineTo(-.14, .38); g.closePath(); }); // bras et plateau
  shape(() => { g.moveTo(.4, -.75); g.lineTo(.82, -.75); g.lineTo(.72, -.1); g.lineTo(.52, -.1); g.closePath(); }); // viande
  for (const h of [-.6, -.43, -.27]) { g.beginPath(); g.moveTo(.45, h); g.lineTo(.78, h + .05); g.stroke(); }
  g.beginPath(); g.moveTo(.61, -.95); g.lineTo(.61, -.75); g.moveTo(.62, .05); g.lineTo(.62, .5); g.moveTo(.42, .52); g.lineTo(.82, .52); g.stroke();
  g.restore();
}

// ANATOLE en lettres arrondies, comme sur l'enseigne. h = hauteur, step = écart entre les lettres.
function anatole(g, x, y, h, step, width) {
  const w = h * .62, r = w / 2;
  g.lineWidth = width; g.lineCap = 'butt'; g.lineJoin = 'round';
  const arch = (a) => { g.moveTo(a, y + h); g.lineTo(a, y + r); g.arc(a + r, y + r, r, Math.PI, 0); g.lineTo(a + w, y + h); };
  const letters = {
    A: (a) => { arch(a); g.moveTo(a, y + h * .62); g.lineTo(a + w, y + h * .62); },
    N: arch,
    T: (a) => { g.moveTo(a - r * .25, y); g.lineTo(a + w + r * .25, y); g.moveTo(a + r, y); g.lineTo(a + r, y + h); },
    O: (a) => { g.roundRect(a, y, w, h, r); },
    L: (a) => { g.moveTo(a, y); g.lineTo(a, y + h); g.lineTo(a + w, y + h); },
    E: (a) => { g.moveTo(a + w, y); g.lineTo(a, y); g.lineTo(a, y + h); g.lineTo(a + w, y + h); g.moveTo(a, y + h / 2); g.lineTo(a + w * .9, y + h / 2); },
  };
  [...'ANATOLE'].forEach((c, i) => { g.beginPath(); letters[c](x + i * step); g.stroke(); });
}

export function buildKebab(scene) {
  const { x: ox, z: oz } = KEBAB, { w, d, ceiling: H, front, terrace } = SHOP;
  const lambert = (color, glow = 0, o = {}) => new THREE.MeshLambertMaterial({ color, emissive: new THREE.Color(color).multiplyScalar(glow), ...o });
  const textured = (map, glow = 0) => new THREE.MeshLambertMaterial({ map, emissive: new THREE.Color(glow, glow, glow), emissiveMap: map });
  const all = (m) => [m, m, m];
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(ox + x, y, oz + z);
    scene.add(m);
    return m;
  };
  // Panneau dessiné : draw reçoit un contexte gradué en mètres. ry = orientation.
  const panel = (pw, ph, x, y, z, ry, draw, { ppm = 100, glow = .3, clear = false } = {}) => {
    const c = document.createElement('canvas');
    c.width = Math.round(pw * ppm); c.height = Math.round(ph * ppm);
    const g = c.getContext('2d');
    g.scale(ppm, ppm);
    draw(g);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const mat = textured(map, glow);
    if (clear) Object.assign(mat, { transparent: true, depthWrite: false });
    const m = add(new THREE.PlaneGeometry(pw, ph), mat, x, y, z);
    m.rotation.y = ry;
    return m;
  };

  // ---------- Murs et mobilier ----------
  const stone = canvasTexture(256, (g, s) => {
    speckle(g, s, '#d9dade', 900, .1);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
      const v = 205 + Math.random() * 40;
      g.fillStyle = `rgb(${v},${v},${v + 5})`;
      g.fillRect(x * 64 + (y % 2) * 26 + 2, y * 32 + 2, 60, 29);
    }
  }, .5, 1);
  const slats = canvasTexture(128, (g, s) => {
    g.fillStyle = '#17161a'; g.fillRect(0, 0, s, s);
    for (let x = 0; x < 8; x++) { g.fillStyle = '#26242a'; g.fillRect(x * 16, 0, 12, s); }
  });
  const tiles = canvasTexture(128, (g, s) => {
    g.fillStyle = '#2b1d1a'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#4b3a35'; g.lineWidth = 3; g.strokeRect(0, 0, s / 2, s); g.strokeRect(s / 2, 0, s / 2, s);
  }, 2, 2);
  const orange = lambert(ORANGE, .28), black = lambert(0x1d1a1a, .2), steel = lambert(0xb9c0c6, .15), white = lambert(0xe9ecf0, .12);
  const glass = new THREE.MeshLambertMaterial({ color: 0xbfd6e0, transparent: true, opacity: .16, depthWrite: false });
  const smoked = new THREE.MeshLambertMaterial({ color: 0x2c3034, transparent: true, opacity: .62, depthWrite: false });
  const looks = {
    wall: all(lambert(0xc9c0ae, .22)), stone: all(textured(stone)), frame: all(white), fascia: all(textured(slats)),
    roof: [white, lambert(0x56575a), lambert(0xd9cdb8, .3)], glass: all(glass), smoked: all(smoked), steel: all(steel),
    fridge: all(lambert(0xcfdbe6, .25)), orange: all(orange), counter: all(textured(tiles, .2)), black: all(black), wood: all(lambert(0xa98a63, .25)),
  };
  for (const [kind, mats] of Object.entries(looks)) {
    const mesh = mergeBoxes(scene, BOXES.filter((b) => b.kind === `k-${kind}`), mats);
    if (kind === 'glass' || kind === 'smoked') mesh.castShadow = false;
  }

  // ---------- Façade ----------
  panel(w, front - 3.5, w / 2, (front + 3.5) / 2, d + .27, 0, (g) => {
    mascot(g, 1.9, 1.62, 1.12, '#b8434f', '#aeb9d6');
    g.strokeStyle = PINK;
    anatole(g, 4.3, .35, 1.02, 2, .2);
    g.fillStyle = PINK; g.font = `1.25px ${FONT}`; g.textBaseline = 'alphabetic';
    g.letterSpacing = '.42px';
    g.fillText('kebab grill', 5.6, 2.62);
  }, { ppm: 64, glow: .35, clear: true });
  panel(4.4, .42, 17, 1.5, d - .14, 0, (g) => {
    g.fillStyle = '#dfe4e6'; g.font = 'italic .3px "Brush Script MT", "Segoe Script", cursive'; g.textAlign = 'center';
    g.fillText('Anatole Grill Kebab Bienvenue', 2.2, .3);
  }, { clear: true });
  panel(20, .85, 10, .57, terrace + .075, 0, (g) => {
    g.globalAlpha = .75; g.strokeStyle = '#c9ced2';
    for (let i = 0; i < 5; i++) {
      mascot(g, i * 4 + .85, .42, .34, '#c9ced2', '#3a3f43');
      g.strokeStyle = '#c9ced2';
      anatole(g, i * 4 + 1.45, .3, .3, .33, .04);
      g.fillStyle = '#c9ced2'; g.fillRect(i * 4 + .4, .76, 3.4, .03);
    }
  }, { ppm: 64, clear: true });
  for (const x of [3, 18]) panel(1.3, .46, x, .86, terrace + .1, 0, (g) => {
    g.fillStyle = '#d3232c'; g.beginPath(); g.roundRect(0, 0, 1.3, .46, .1); g.fill();
    g.fillStyle = '#fff'; g.font = `.19px ${FAT}`; g.textAlign = 'center';
    g.fillText('PARKING PRIVE', .65, .2); g.fillText('ANATOLE', .65, .4);
  }, { ppm: 128, clear: true });
  add(new THREE.CylinderGeometry(.16, .16, 2.6, 12), lambert(0x4b4d50), 18.6, H + 1.6, 10);
  add(new THREE.CylinderGeometry(.26, .26, .2, 12), lambert(0x3a3c3f), 18.6, H + 3, 10);
  // Palmiers nains de la terrasse
  const leaf = new THREE.ConeGeometry(.07, 1.2, 4).translate(0, .6, 0), green = lambert(0x55752f, .1, { side: THREE.DoubleSide });
  for (const x of [3, 19]) {
    add(new THREE.CylinderGeometry(.3, .22, .5, 14), lambert(0x3b3f43), x, .25, d + 1);
    for (let i = 0; i < 18; i++) {
      const m = add(leaf, green, x, .5, d + 1);
      m.rotation.order = 'YXZ';
      m.rotation.set(.35 + (i % 3) * .4, i * 2.4, 0);
    }
  }

  // ---------- Salle ----------
  // Sol : le même carrelage sombre partout
  const floor = panel(w - .8, d - .6, w / 2, .03, d / 2, 0, (g) => {
    g.fillStyle = '#3a2c28'; g.fillRect(0, 0, 24, 16);
    g.strokeStyle = '#2c211e'; g.lineWidth = .04;
    for (let i = 0; i <= 24; i++) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 16); g.moveTo(0, i); g.lineTo(24, i); g.stroke(); }
  }, { ppm: 48, glow: .22 });
  floor.rotation.x = -Math.PI / 2;

  // Mur du fond à triangles, avec l'horloge et le logo
  panel(d - .8, H, w - .42, H / 2, d / 2, -Math.PI / 2, (g) => {
    const s = .24, greys = ['#e9e7e2', '#cfccc6', '#a3a09b', '#77746f', '#4a4744', '#2e2c2a'];
    for (let y = 0; y * s < H; y++) for (let x = -1; x * s * .5 < d; x++) {
      const a = x * s * .5, b = y * s, up = (x + y) % 2 === 0;
      g.fillStyle = greys[Math.floor(Math.random() * greys.length)];
      g.beginPath();
      if (up) { g.moveTo(a, b + s); g.lineTo(a + s / 2, b); g.lineTo(a + s, b + s); } else { g.moveTo(a, b); g.lineTo(a + s, b); g.lineTo(a + s / 2, b + s); }
      g.fill();
    }
    // Horloge
    g.fillStyle = '#5c666c'; g.beginPath(); g.arc(8.6, .9, .4, 0, 7); g.fill();
    g.fillStyle = '#b9c4c8'; g.beginPath(); g.arc(8.6, .9, .34, 0, 7); g.fill();
    g.strokeStyle = '#22282b'; g.lineWidth = .03;
    g.beginPath(); g.moveTo(8.4, .78); g.lineTo(8.6, .9); g.lineTo(8.62, .62); g.stroke();
    // Logo
    g.translate(6.4, 1.8); g.scale(1.5, 1.5); g.translate(-6.55, -1.8);
    g.fillStyle = '#151515'; g.fillRect(5.6, 1.5, 1.9, .5); g.fillRect(6, 1.35, .08, .85); g.fillRect(7, 1.35, .08, .85); g.fillRect(6.2, 2, .7, .25);
    g.fillStyle = '#f2efe9'; g.textAlign = 'center'; g.font = `.42px ${FAT}`; g.fillText('ANATOLE', 6.55, 1.92);
    g.font = `.2px ${FAT}`; g.fillText('2004', 6.55, 2.2);
  }, { ppm: 80, glow: .3 });

  // Carrelage de la cuisine
  panel(12.4, H, 7, H / 2, .42, 0, (g) => {
    g.fillStyle = '#cfc3a8'; g.fillRect(0, 0, 13, 5);
    g.strokeStyle = '#8f8570'; g.lineWidth = .025;
    for (let i = 0; i < 32; i++) { g.beginPath(); g.moveTo(i * .4, 0); g.lineTo(i * .4, 5); g.moveTo(0, i * .4); g.lineTo(13, i * .4); g.stroke(); }
  }, { ppm: 40 }).position.x = ox + 9.6;

  // Panneaux au-dessus du comptoir : quatre photos de plats puis le menu
  const food = [
    ['SANDWICHS', (g) => { blob(g, '#c98d4b', .62, .62, .42, .3); blob(g, '#5f9a2c', .62, .52, .38, .16); blob(g, '#7a3d1d', .62, .48, .3, .13); blob(g, '#d8382b', .72, .46, .1, .06); blob(g, '#e3b273', .62, .74, .4, .18); }],
    ['TACOS', (g) => { for (const [x, y] of [[.5, .45], [.74, .7]]) { g.fillStyle = '#e0b878'; g.beginPath(); g.roundRect(x - .34, y - .15, .68, .3, .08); g.fill(); g.strokeStyle = '#9a6a34'; g.lineWidth = .02; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(x - .3 + i * .11, y - .13); g.lineTo(x - .24 + i * .11, y + .13); g.stroke(); } } }],
    ['TEX MEX', (g) => { for (let i = 0; i < 16; i++) blob(g, ['#e88a22', '#c65a17', '#f2b03a'][i % 3], .25 + Math.random() * .45, .42 + Math.random() * .38, .08, .065); g.fillStyle = '#cf3a22'; g.fillRect(.85, .5, .2, .34); }],
    ['BURGERS', (g) => { blob(g, '#d9923f', .62, .42, .36, .17); g.fillStyle = '#6aa532'; g.fillRect(.24, .48, .76, .07); g.fillStyle = '#e2382c'; g.fillRect(.28, .55, .68, .06); g.fillStyle = '#5a2c17'; g.fillRect(.26, .61, .72, .1); g.fillStyle = '#f2b92f'; g.fillRect(.26, .7, .72, .035); blob(g, '#c9822f', .62, .78, .36, .09); }],
  ];
  function blob(g, color, x, y, rx, ry) { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); }
  panel(10.2, H - 3.12, 9.1, (H + 3.12) / 2, 6.91, 0, (g) => {
    g.fillStyle = '#121212'; g.fillRect(0, 0, 11, 2);
    food.forEach(([title, draw], i) => {
      g.save(); g.translate(i * 1.27, 0);
      g.fillStyle = '#e4602a'; g.fillRect(.02, 0, 1.22, .24);
      g.fillStyle = '#fff'; g.font = `.2px ${FAT}`; g.textAlign = 'center'; g.fillText(title, .63, .2);
      g.translate(0, .06);
      draw(g);
      g.restore();
    });
    // Menu écrit à la craie
    ['KEBAB', 'TACOS', 'BURGERS', 'ASSIETTES'].forEach((t, i) => {
      const x = 5.3 + i * 1.22;
      g.fillStyle = '#f0a03a'; g.font = `.16px ${FAT}`; g.textAlign = 'left'; g.fillText(t, x, .2);
      for (let k = 0; k < 7; k++) { g.fillStyle = '#cfcfc9'; g.fillRect(x, .3 + k * .1, .4 + Math.random() * .35, .025); g.fillRect(x + .9, .3 + k * .1, .14, .025); }
    });
  }, { ppm: 110, glow: .75 });

  // Devant du comptoir : damier, logo et bandeau « Bienvenue »
  panel(5.2, 1.1, 11.6, .55, 7.51, 0, (g) => {
    g.fillStyle = '#2b1d1a'; g.fillRect(0, 0, 6, 2);
    for (let y = 0; y < 3; y++) for (const x of [0, 1, 2, 11, 12, 13, 14, 15]) if ((x + y) % 2) { g.fillStyle = '#efe9df'; g.fillRect(x * .325, .3 + y * .27, .31, .255); }
    g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, 6, .26);
    g.fillStyle = '#f2f2ee'; g.textAlign = 'center'; g.font = 'italic .24px "Brush Script MT", "Segoe Script", cursive';
    g.fillText('Anatole Grill Kebab Bienvenue', 2.6, .2);
    g.fillStyle = '#1a0f0d'; g.fillRect(1.2, .28, 2.2, .82);
    g.fillStyle = '#e9a23c'; g.font = `.22px ${FAT}`; g.fillText('ANATOLE', 2.3, .48);
    mascot(g, 2.33, .74, .25, '#7a1d16', '#efe0cf');
    g.fillStyle = '#e9a23c'; g.fillText('GRILL', 1.6, 1.04); g.fillText('KEBAB', 3.02, 1.04);
  }, { ppm: 128 });
  panel(.5, .5, 8.35, 1.08, 7.61, 0, (g) => {
    g.fillStyle = '#2c5a50'; g.fillRect(0, 0, .5, .5);
    g.strokeStyle = '#fff'; g.lineWidth = .03; g.beginPath(); g.arc(.25, .25, .17, 0, 7); g.moveTo(.2, .2); g.lineTo(.22, .34); g.lineTo(.29, .34); g.lineTo(.31, .2); g.stroke();
  }, { ppm: 128 });

  // Boutons noirs des banquettes
  const button = new THREE.SphereGeometry(.05, 8, 6);
  for (const x of BENCHES) for (const z of [12.95, 13.7, 14.45]) { add(button, black, x - .12, .95, z); add(button, black, x + .13, .95, z); }
  for (let i = 0; i < 9; i++) add(button, black, 23.35, 1, 1.6 + i * .92);

  // Fauteuils ronds, moitié orange moitié noirs, et table haute
  const tub = new THREE.CylinderGeometry(.48, .4, .85, 24, 1, true, 0, Math.PI * 1.5), cushion = new THREE.CylinderGeometry(.4, .38, .45, 20);
  CHAIRS.forEach(([x, z], i) => {
    const dark = i === 0, shell = lambert(dark ? 0x211d1d : ORANGE, .25, { side: THREE.DoubleSide });
    add(tub, shell, x, .43, z).rotation.y = i === 0 ? Math.PI * .75 : -Math.PI / 4 ;
    add(cushion, black, x, .24, z);
  });
  add(new THREE.CylinderGeometry(.5, .5, .06, 24), looks.wood[0], 22.2, 1.05, 10.9);
  add(new THREE.CylinderGeometry(.06, .06, 1.02, 10), black, 22.2, .51, 10.9);
  add(new THREE.CylinderGeometry(.28, .32, .05, 20), black, 22.2, .03, 10.9);

  // Broche à kebab qui tourne, sauces et bouteilles sur le comptoir
  const meat = textured(canvasTexture(128, (g, s) => {
    g.fillStyle = '#8a4a22'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 160; i++) { g.fillStyle = ['#6b3214', '#a9602d', '#c27b3f', '#4e230e'][i % 4]; g.fillRect(Math.random() * s, Math.random() * s, 10 + Math.random() * 26, 3 + Math.random() * 4); }
  }), .3);
  const spit = new THREE.Group();
  spit.position.set(ox + 12.5, 1, oz + 2.2);
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(.36, .2, 1.15, 14), meat);
  cone.position.y = .95;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, 1.75, 8), steel);
  rod.position.y = .9;
  spit.add(cone, rod);
  scene.add(spit);
  add(new THREE.BoxGeometry(.9, .1, .9), steel, 12.5, 1.04, 2.2);
  add(new THREE.BoxGeometry(.9, 1, .9), steel, 12.5, .5, 2.2);
  add(new THREE.BoxGeometry(.08, 1.5, .8), lambert(0xff5a1a, .9), 12.02, 1.85, 2.2); // résistance chauffante
  const bottle = new THREE.CylinderGeometry(.05, .06, .26, 10);
  [0xb3201a, 0xe07a1f, 0xe8b52a, 0xf0ece0, 0xb3201a, 0x3b2a20].forEach((c, i) => add(bottle, lambert(c, .3), 4.3 + i * .16, 1.43, 6.8));
  add(new THREE.CylinderGeometry(.13, .13, .3, 14), lambert(0xd8463a, .3), 9.5, 1.31, 6.9);
  add(new THREE.BoxGeometry(.5, .3, .4), black, 13.6, 1.31, 5);

  // Suspensions au-dessus des banquettes
  const shade = new THREE.CylinderGeometry(.17, .17, .42, 16), cord = new THREE.CylinderGeometry(.012, .012, .7, 6);
  const glowing = new THREE.MeshBasicMaterial({ color: 0xffe3ae });
  for (const x of BENCHES) { add(shade, glowing, x + 2.1, H - .9, 13.8); add(cord, black, x + 2.1, H - .35, 13.8); }
  const spot = new THREE.CylinderGeometry(.2, .2, .04, 18);
  for (const [x, z] of [[17, 4], [20, 8], [10, 9.5], [4, 9.5], [8, 4]]) add(spot, glowing, x, H - .02, z);
  const light = new THREE.PointLight(0xffc98a, 26, 24, 1.6);
  light.position.set(ox + 14, 2.3, oz + 10);
  scene.add(light);

  return { update(now) { spit.rotation.y = now / 900; } };
}
