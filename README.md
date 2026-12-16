# Nextbot Run

Jeu 3D multijoueur dans le navigateur : fuis les nextbots le plus longtemps possible.

## Lancer en local

    npm install
    npm start

Puis ouvre http://localhost:3000.

## Mettre en ligne sur Render

1. Envoie ce dossier sur un dépôt GitHub (`node_modules` est déjà ignoré).
2. Sur Render : **New > Blueprint**, puis choisis le dépôt. Le fichier `render.yaml` règle tout.

Tout le monde peut importer des nextbots. Pour le réserver à certains, ajoute une variable `ADMIN_CODE` sur Render : ce code sera alors exigé pour ajouter ou supprimer.

## Durée de vie des imports

Les images et les sons ne sont pas conservés : ils sont effacés 30 secondes après le départ du dernier
visiteur (un onglet ouvert sur le menu compte), et à chaque démarrage du serveur.

## Console admin

En jeu, la touche ² ouvre une console protégée par mot de passe. Commande : `addmoney 50`.
Le mot de passe est la variable `CONSOLE_PASSWORD` : dans un fichier `.env` en local, dans **Environment** sur Render.
Sans cette variable, la console est désactivée.

## Modifier la map

Elle est dessinée en texte dans `public/map.js` : `#` mur, `c` caisse, `.` sol,
`B` mur de l'immeuble, `i` intérieur de l'immeuble (et ses portes), `s` escalier, `K` kebab (son plan est dans `public/kebab-plan.js`).
La grille ne décrit que le rez-de-chaussée : les étages, les escaliers et l'héliport sont construits plus bas dans le même fichier.
Garde des lignes de même longueur, un contour de murs, et aucune zone fermée.

## Lancer les tests

    npm test
