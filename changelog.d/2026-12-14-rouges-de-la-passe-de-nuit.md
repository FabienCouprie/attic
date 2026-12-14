### Fixed

- **LES DIX ROUGES DU PREMIER PASSAGE DE NUIT ONT LEUR REMÈDE, ET LE RYTHME DE CANTOR TIENT SA GRAINE.**
  Le premier passage complet de `e2e-nuit.yml` (run 49365826186, 2026-12-14) a pris 104,7 min pour
  345 cas : 309 verts, 26 sautés avec leur raison, 10 rouges dans 8 specs. Chaque rouge a reçu une
  cause et une décision de Fabien (N4-A à N11-A, sauf N8, reposée).
  - **Le rythme de Cantor rendait deux sons à la même graine (N9-A), et la faute était réelle**, ce
    poste la reproduisant comme le runner : crête `0.899122119` puis `0.899122179`. La graine n'y
    était pour rien. Chromium additionne les voix reliées à une même entrée dans un ordre qui change
    d'un rendu à l'autre, et la virgule flottante n'est pas associative. Mesuré dans une même page :
    cent vingt voix sur la destination d'un `OfflineAudioContext` diffèrent sur quelque 122 000
    échantillons des 192 000 d'un rendu à l'autre ; en arbre de sommes à deux entrées, aucun écart
    sur six rendus. `src/audio/somme-en-arbre.ts` relie désormais les voix de Cantor ainsi ; cinq
    rendus à la graine 4242 sont identiques, contre 6 000 à 7 700 échantillons d'écart avant.
    `somme-en-arbre.test.ts` (6 cas) vérifie la forme de l'arbre ; vu rouge sur une faute plantée,
    toutes les voix reliées droit à la destination (5 cas sur 6).
  - **Deux specs étaient périmées depuis des semaines** sans que rien ne le dise, faute de tourner
    sur une pull request. `compositeur-dans-application` attendait 46 réglages : « Gamme de la
    mélodie » en fait 47 depuis le 2026-12-07 (N4-A). `crossmodal` attendait qu'un parfum inconnu ne
    joue rien : depuis le 2026-11-22, le moteur le remplace par le défaut déclaré et le dit (N5-A).
  - **Le corpus des chorals de Bach manquait au runner** (N6-A) : l'exemple
    `deux-corpus-trois-harmonisations` rougissait dans `empreintes-exemples` et `journal-de-passe`
    sur « Unexpected token '<' ». Le workflow le tire par `scripts/modeles.cjs`, empreinte vérifiée.
  - **`graines-tenues` coupe la banque sf2** (N7-A, `tests-e2e/couper-le-soundfont.ts`) : en
    synthèse « Automatique », « Boîte à groove » et « Camelot » changeaient de son selon que la
    banque avait fini de charger. Sans banque, ce poste rend exactement la seconde valeur du runner.
    `empreintes.spec.ts`, qui avait écrit la même coupure en ligne, emploie désormais cette aide.
  - **L'écran du runner passe en 1920 × 1080** (N11-A, `scripts/ecran-du-runner.ps1`) : à 1024 × 768,
    la fenêtre d'Electron tombait à 1008 × 681 et l'inspecteur couvrait le nœud que
    `ouverture-sans-reecriture` et `persistance-aller-retour` déplacent. L'étape ne bloque pas la
    passe, et écrit l'écran obtenu dans le résumé du run.
  - **`lecteur-apercu-perdu-dans-application` attend 90 s au lieu de 30 et écrit ce qui reste**
    (N10-A) : le runner n'a pas vu l'effacement des blobs que ce poste voit à chaque fois, pour une
    cause encore inconnue. Le temps de l'effacement s'écrit aussi quand il a lieu.
  - Vérifié : `tsc -b`, oxlint, vitest complet (1 147 fichiers, 16 297 cas ; la table
    `DEPENDANCES-AUDIO.md` régénérée pour le module neuf). Rejouées sur ce poste : les deux cas du
    compositeur, le cas crossmodal, les deux de l'aperçu perdu (effacement en 0,3 s), et
    `graines-tenues` sur boite-groove, camelot et rythme-cantor. Le script d'écran est essayé à blanc
    (le pilote accepte 1920 × 1080). Ce poste ne reproduit pas la course de la banque, ni l'écran
    du runner : la passe complète de cette pull request, sur le runner, les mesure.
