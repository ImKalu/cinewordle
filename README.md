# CINÉWORDLE

Jeu de devinettes cinéma inspiré de Wordle : films, acteurs, actrices et cinéastes.

**Jouer :** https://imkalu.github.io/cinewordle/ (GitHub Pages, branche `main`, racine).

**Sur iPhone :** ouvrir cette adresse dans Safari → Partager → Sur l'écran d'accueil → Ajouter.
L'icône lance le jeu en plein écran, et après une première ouverture en ligne il s'ouvre aussi sans réseau.

## Contenu

- `cinewordle.html` : **le jeu**, un seul fichier autonome (fonctionne aussi ouvert tel quel).
- `index.html` : copie identique, pour que l'adresse courte du site ouvre le jeu.
- `sw.js` : service worker, garde le jeu sur l'appareil pour l'ouvrir hors ligne (utilisé seulement en https).
- `.nojekyll` : GitHub Pages sert les fichiers tels quels, sans passer par Jekyll.
- `data/*.txt` : la base (une ligne par entrée : `RÉPONSE|niveau|année|indice 1|indice 2|anecdote`).
- `src/` : gabarit HTML, CSS, JavaScript du jeu (`01-…` à `05-…`) et modèle du service worker.
- `build.py` : vérifie la base (doublons, longueurs, niveaux), assemble le jeu et réécrit `cinewordle.html`,
  `index.html` et `sw.js` (la version du service worker suit le jeu, ce qui met à jour la copie des téléphones).

```sh
python3 build.py                 # reconstruit les fichiers du site (nécessite Pillow pour l'icône)
node tests/test-core.js          # logique : coloration, doublons, séparateurs, tirage, mise en page
node tests/test-ui.js /tmp/shots # parcours complet dans Chromium (Playwright), captures dans /tmp/shots
node tests/test-offline.js       # site servi en local, puis rouvert serveur coupé et réseau coupé
```
