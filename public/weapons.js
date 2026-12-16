// Réglages des armes, partagés entre le serveur et le client.
// damage : dégâts par balle, cooldown : ms entre deux tirs, spread : dispersion, max : munitions maximum
export const WEAPONS = {
  pistol: { name: 'Glock', damage: 25, cooldown: 300, pellets: 1, spread: 0.008, max: 24 },
  rifle: { name: 'AK-47', damage: 14, cooldown: 100, pellets: 1, spread: 0.02, max: 60 },
  shotgun: { name: 'Fusil à pompe', damage: 11, cooldown: 900, pellets: 8, spread: 0.06, max: 12 },
  launcher: { name: 'Lance-grenades', damage: 160, cooldown: 1000, pellets: 1, spread: 0, max: 5, radius: 6.5 },
  // Corps à corps : toujours en main, sans munitions ; reach : portée en mètres
  book: { name: 'Livre de CEJM', damage: 25, cooldown: 650, melee: true, reach: 2.4, max: 1 },
  // push : élan donné par l'explosion (m/s), self : dégâts maximum sur le tireur, rebuild : ms avant le retour des murs
  rpg: { name: 'RPG', damage: 160, cooldown: 1100, pellets: 1, spread: 0, max: 4, radius: 6.5, push: 21, self: 12, hole: 1.5, rebuild: 30000 },
  // aimSpread : dispersion quand on vise dans la lunette, zoom : champ de vision en degrés
  sniper: { name: 'Sniper', damage: 90, cooldown: 1500, pellets: 1, spread: 0.05, aimSpread: 0, zoom: 16, range: 260, max: 8 },
};
export const ORDER = Object.keys(WEAPONS); // touches 1 à 7

export const PLAYER_HP = 100;
export const BOT_HP = 150;
export const EYE = 1.65;

// Où apparaissent les armes : [arme, colonne, ligne] sur la grille de map.js
export const SPOTS = [
  ['pistol', 14, 14], ['pistol', 41, 14], ['pistol', 14, 41], ['pistol', 41, 41],
  ['rifle', 27, 21], ['rifle', 28, 34],
  ['shotgun', 17, 17], ['shotgun', 38, 29], ['shotgun', 21, 37],
  ['launcher', 27, 27], ['launcher', 26, 15], // dans l'immeuble, et sur une caisse au nord
  // Tour extérieur de la map
  ['pistol', 8, 8], ['pistol', 47, 8], ['pistol', 8, 47], ['pistol', 47, 47],
  ['rifle', 8, 27], ['rifle', 47, 28], ['shotgun', 20, 11], ['shotgun', 35, 44], ['launcher', 25, 47],
  ['pistol', 1, 1], ['pistol', 54, 1], ['pistol', 1, 54], ['pistol', 54, 54],
  ['rifle', 28, 1], ['rifle', 27, 54], ['shotgun', 1, 28], ['launcher', 54, 27],
  ['rpg', 33, 14], ['rpg', 22, 35], ['rpg', 7, 27], ['rpg', 47, 20],
  ['sniper', 40, 1], ['sniper', 14, 54], ['sniper', 54, 41], ['sniper', 1, 14],
];

// Où apparaissent les medkits : [colonne, ligne]. Ils rendent toute la vie.
export const MEDKITS = [[31, 30], [17, 28], [38, 26], [24, 17], [29, 37], [39, 40],
  [28, 8], [27, 43], [12, 32], [43, 21],
  [14, 1], [41, 54], [1, 41], [54, 14]];

// Tout ce qui se ramasse, dans l'ordre utilisé par le serveur et le client.
export const PICKUPS = [...SPOTS, ...MEDKITS.map(([cx, cz]) => ['medkit', cx, cz])];
