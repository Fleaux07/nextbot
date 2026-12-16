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
  ['pistol', 7, 7], ['pistol', 34, 7], ['pistol', 7, 34], ['pistol', 34, 34],
  ['rifle', 20, 14], ['rifle', 21, 27],
  ['shotgun', 10, 10], ['shotgun', 31, 22], ['shotgun', 14, 30],
  ['launcher', 20, 20], ['launcher', 19, 8], // dans l'immeuble, et sur une caisse au nord
  // Tour extérieur de la map
  ['pistol', 1, 1], ['pistol', 40, 1], ['pistol', 1, 40], ['pistol', 40, 40],
  ['rifle', 1, 20], ['rifle', 40, 21], ['shotgun', 13, 4], ['shotgun', 28, 37], ['launcher', 18, 40],
];

// Où apparaissent les medkits : [colonne, ligne]. Ils rendent toute la vie.
export const MEDKITS = [[24, 23], [10, 21], [31, 19], [17, 10], [22, 30], [32, 33],
  [21, 1], [20, 36], [5, 25], [36, 14]];

// Tout ce qui se ramasse, dans l'ordre utilisé par le serveur et le client.
export const PICKUPS = [...SPOTS, ...MEDKITS.map(([cx, cz]) => ['medkit', cx, cz])];
