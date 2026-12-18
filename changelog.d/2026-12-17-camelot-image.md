### Fixed

- **LA ROUE DE CAMELOT AFFICHE DE NOUVEAU SON IMAGE DANS SON NŒUD.** Le correctif des résultats ne cherchait l'image et le fichier MIDI que dans le premier `File` des sorties d'un nœud ; « Roue de Camelot » rend `[Audio, MIDI, Image]`, et son premier `File` est le MIDI. L'image n'était donc jamais reconnue, et la vue restait sur le message d'attente.
  - **Ce qui change.** `src/ui/correctif-resultat.ts` cherche l'image et le MIDI parmi tous les `File` des sorties, chacun selon son type MIME, sans dépendre de l'ordre des ports.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; `src/ui/correctif-resultat.test.ts` : 25 cas verts, dont le cas neuf `[Audio, MIDI, Image]` vu rouge avant le correctif ; 5 fichiers de gardes ciblés, 69 cas verts ; `DEV_URL=http://localhost:5175 npx playwright test tests-e2e/camelot-image.spec.ts` : 1 cas vert en 11,5 s, l'image SVG de la roue est affichée dans le nœud après le run (`naturalWidth > 0`).
