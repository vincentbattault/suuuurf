# Suuurf

Jeu de surf 3D dans le navigateur (WebGL 2, Three.js 0.187, aucun outil de build).

## Lancer en local

Les modules JavaScript ne se chargent pas depuis un double-clic sur `index.html` : il faut un petit serveur.

```bash
python3 -m http.server 8123
```

Puis ouvrir http://localhost:8123

## Commandes

| Touche | Sur la vague | En l'air |
| --- | --- | --- |
| ← → (ou Q/D, A/D) | tourner | faire tourner la planche |
| ↑ | accélérer | salto arrière |
| ↓ | freiner, laisser venir le tube | salto avant |
| Espace | tenir pour charger, relâcher pour sauter | tenir pour attraper la planche (+ ↑ nose, + ↓ method) |

Trackpad : le pointeur dirige, le clic remplace Espace. P pause, R recommencer, T lumière, N musique, M son, F plein écran, H masquer l'interface.

## Où toucher quoi

- `js/player.js` : glisse, figures, score, chute
- `js/wave.js` : forme de la vague (partagée par la physique et le rendu)
- `js/ocean.js` : aspect de l'eau et de l'écume ; `js/lip.js` : voile de vent, embruns et gouttes de la lèvre ; `js/particles.js` : gerbes de la planche
- `js/surfer.js` : surfeur, poses et tenue ; `js/skeleton.js` : squelette ; `js/post.js` : flou, halo, couleurs
- `js/pace.js` : cadence ; mesure l'écran et la carte graphique au chargement, puis baisse ou remonte la finesse du rendu si des images sautent. Les trois lumières et toutes les situations du jeu sont préparées derrière l'écran de chargement (`repeter` dans `js/main.js`)
- `js/sky.js` : les trois ambiances ; `js/camera.js` : cadrages
- `tools/` : scripts qui ont fabriqué les ciels et le surfeur de `assets/`
