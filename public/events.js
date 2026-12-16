// Évènements de la partie : amongus, nuke et largage du sniper (partagé entre le serveur et le client).
export const HUNT = { after: 100000, speed: 10.5 }; // ms de survie avant qu'un amongus vienne chercher le joueur
// En ms. delay : entre l'achat et la cinématique ; impact et scene : moment de l'explosion et durée de la cinématique ;
// rebuild : temps avant la reconstruction, wave : écart entre deux vagues de murs reconstruits.
export const NUKE = { delay: 10000, impact: 3200, scene: 11000, rebuild: 120000, wave: 400 };
// L'avion passe toutes les 2 minutes ; reach : distance parcourue avant et après le largage
export const PLANE = { every: 120000, y: 48, speed: 45, reach: 220, fall: 7, max: 3 };
