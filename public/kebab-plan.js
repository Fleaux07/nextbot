// Plan du kebab : boîtes pleines (affichage et collisions), en mètres depuis son coin nord-ouest.
// La façade est côté sud (z = 16), la terrasse devant, la cuisine au nord.
export const SHOP = { w: 24, d: 16, ceiling: 4.2, front: 6.6, terrace: 18.5 };
export const BENCHES = [2.6, 6.8, 11, 15.2]; // dossiers des banquettes le long des fenêtres
export const PANES = [0.4, 4.4, 8.4, 12.4, 16.4, 20.5]; // montants de la vitrine

export function kebabBoxes(ox, oz) {
  const list = [];
  const box = (kind, x0, x1, y0, y1, z0, z1) =>
    list.push({ kind: `k-${kind}`, x0: ox + x0, x1: ox + x1, y0, y1, z0: oz + z0, z1: oz + z1, glass: kind === 'glass' || kind === 'smoked' });
  const { w, d, ceiling: H, front, terrace } = SHOP;

  // Murs, avec une porte de service au nord (cuisine) et l'entrée au sud-est
  box('wall', 0, 0.4, 0, H, 0, d);
  box('wall', w - 0.4, w, 0, H, 0, d);
  box('wall', 0.4, 0.7, 0, H, 0, 0.4);
  box('wall', 3.3, w - 0.4, 0, H, 0, 0.4);
  box('wall', 0.7, 3.3, 3.4, H, 0, 0.4);
  box('stone', 0.4, 20.5, 0, 1.1, 15.6, d);
  box('frame', 0.4, w - 0.4, 3.4, H, 15.6, d);
  box('frame', 0.4, 20.5, 1.1, 1.2, 15.55, d + 0.05);
  for (const x of PANES) box('frame', x, x + 0.2, x === 20.5 ? 0 : 1.2, 3.4, 15.6, d);
  box('frame', 23.3, w - 0.4, 0, 3.4, 15.6, d);
  for (let i = 0; i < PANES.length - 1; i++) box('glass', PANES[i] + 0.2, PANES[i + 1], 1.2, 3.4, 15.76, 15.84);
  box('roof', 0, w, H, H + 0.3, 0, d);
  box('fascia', 0, w, 3.5, front, d, d + 0.25);

  // Terrasse : garde-corps en verre fumé, ouvert devant l'entrée
  box('smoked', 0, 20, 0.12, 1.02, terrace, terrace + 0.06);
  box('smoked', 0, 0.06, 0.12, 1.02, d + 0.25, terrace);
  box('steel', 0, 20, 1.02, 1.12, terrace - 0.03, terrace + 0.09);
  box('steel', -0.02, 0.08, 1.02, 1.12, d + 0.25, terrace);
  for (let x = 0; x <= 20; x += 4) box('steel', x, x + 0.1, 0, 1.02, terrace - 0.08, terrace + 0.02);

  // Cuisine : plaques, hotte et comptoir en L, panneaux du menu au-dessus
  box('steel', 5, 12, 0, 1, 0.4, 1.5);
  box('steel', 5, 12, 3.1, 3.9, 0.4, 2);
  box('fridge', 4, 7.6, 0, 0.6, 6.5, 7.7);
  box('glass', 4, 7.6, 0.6, 1.25, 6.5, 7.7);
  box('steel', 4, 7.6, 1.25, 1.3, 6.5, 7.7);
  box('orange', 7.8, 8.9, 0, 1.35, 6.6, 7.6);
  box('counter', 9, 14.2, 0, 1.1, 6.5, 7.5);
  box('counter', 13.2, 14.2, 0, 1.1, 0.4, 6.5);
  box('black', 8.95, 14.3, 1.1, 1.16, 6.4, 7.6);
  box('black', 13.1, 14.3, 1.1, 1.16, 0.4, 6.4);
  box('black', 4, 14.2, 3.1, H, 6.7, 6.9);

  // Banquettes dos à dos et tables, contre la tablette des fenêtres
  box('wood', 0.4, 20.4, 0.9, 1, 15.05, 15.6);
  box('wall', 0.4, 20.4, 0, 0.9, 15.25, 15.6);
  for (const x of BENCHES) {
    box('orange', x - 0.12, x + 0.13, 0, 1.25, 12.4, 15.05);
    box('orange', x - 0.75, x - 0.12, 0.12, 0.55, 12.4, 15.05);
    box('orange', x + 0.13, x + 0.8, 0.12, 0.55, 12.4, 15.05);
    box('black', x + 1.6, x + 2.6, 0.74, 0.82, 12.5, 15.05);
    box('black', x + 2.03, x + 2.17, 0, 0.74, 13.6, 13.8);
  }
  // Grande banquette du fond
  box('orange', 22.75, 23.35, 0.12, 0.55, 1, 9.5);
  box('orange', 23.35, 23.6, 0, 1.3, 1, 9.5);
  // Petites tables côté ouest (les fauteuils ronds sont dessinés à part)
  for (const [x, z] of [[5.1, 9.3], [0.6, 9.6]]) {
    box('black', x, x + 1, 0.74, 0.82, z, z + 1);
    box('black', x + 0.43, x + 0.57, 0, 0.74, z + 0.43, z + 0.57);
  }
  // Collisions seulement : fauteuils et table haute
  for (const [x, z] of CHAIRS) box('hidden', x - 0.45, x + 0.45, 0, 0.85, z - 0.45, z + 0.45);
  box('hidden', 21.8, 22.6, 1, 1.08, 10.5, 11.3);
  return list;
}
export const CHAIRS = [[4.4, 9.8], [6.8, 9.8], [2.4, 10.1]]; // fauteuils ronds
