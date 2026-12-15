// Réglages des armes, partagés entre le serveur et le client.
// damage : dégâts par balle, cooldown : ms entre deux tirs, spread : dispersion, max : munitions maximum
export const WEAPONS = {
  pistol: { name: 'Glock', damage: 25, cooldown: 300, pellets: 1, spread: 0.008, max: 24 },
  rifle: { name: 'AK-47', damage: 14, cooldown: 100, pellets: 1, spread: 0.02, max: 60 },
  shotgun: { name: 'Fusil à pompe', damage: 11, cooldown: 900, pellets: 8, spread: 0.06, max: 12 },
  launcher: { name: 'Lance-grenades', damage: 160, cooldown: 1000, pellets: 1, spread: 0, max: 5, radius: 6.5 },
};
export const ORDER = Object.keys(WEAPONS); // touches 1 à 4

export const PLAYER_HP = 100;
export const BOT_HP = 150;
export const EYE = 1.65;

// Où apparaissent les armes : [arme, colonne, ligne] sur la grille de map.js
export const SPOTS = [
  ['pistol', 1, 1], ['pistol', 28, 1], ['pistol', 1, 28], ['pistol', 28, 28],
  ['rifle', 14, 8], ['rifle', 15, 21],
  ['shotgun', 4, 4], ['shotgun', 25, 16], ['shotgun', 8, 24],
  ['launcher', 14, 14], ['launcher', 13, 2], // dans l'immeuble, et sur une caisse au nord
];

// Où apparaissent les medkits : [colonne, ligne]. Ils rendent toute la vie.
export const MEDKITS = [[18, 17], [4, 15], [25, 13], [11, 4], [16, 24], [26, 27]];

// Tout ce qui se ramasse, dans l'ordre utilisé par le serveur et le client.
export const PICKUPS = [...SPOTS, ...MEDKITS.map(([cx, cz]) => ['medkit', cx, cz])];
