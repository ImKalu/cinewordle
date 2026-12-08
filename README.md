# CINÉWORDLE

Jeu de devinettes cinéma inspiré de Wordle. Tout le projet vit dans ce dossier,
à part du site TCG (la collection de cartes ne liste que les images de `cards/`).

- `cinewordle.html` : **le jeu**, un seul fichier autonome (à ouvrir tel quel).
- `data/*.txt` : la base (une ligne par entrée : `RÉPONSE|niveau|année|indice 1|indice 2|anecdote`).
- `src/` : gabarit HTML, CSS et JavaScript (cœur du jeu, système, interface, partie, application).
- `build.py` : vérifie la base (doublons, longueurs, niveaux), l'insère avec le CSS, le JS et l'icône, et réécrit `cinewordle.html`.

```sh
python3 build.py                 # reconstruit cinewordle.html (nécessite Pillow pour l'icône)
node tests/test-core.js          # logique : coloration, doublons, séparateurs, tirage, mise en page
node tests/test-ui.js /tmp/shots # parcours complet dans Chromium (Playwright), captures dans /tmp/shots
```
