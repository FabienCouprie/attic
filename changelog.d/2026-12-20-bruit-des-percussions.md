### Fixed

- **LA MÊME GRAINE REND LA MÊME BATTERIE, QUOI QUE LA SESSION AIT JOUÉ AVANT.** Décisions G1-A, G2-A et G3-A
  de Fabien (2026-12-20, « les trois A »). Tone fabrique le bruit de la caisse claire et du clap une seule
  fois par page, puis le garde : semer `Math.random` avant chaque frappe n'agissait en entier que sur la
  première. Ensuite la graine ne choisissait plus que l'endroit où lire le bruit du premier demandeur.
  - **Ce que l'utilisateur entendait**, relevé dans l'interface, « Boîte à groove » à la graine 4242 :
    `0.188704993` au premier lancement, `0.190652715` après une remise à zéro, après un réglage changé puis
    remis, ou dans une seconde boîte identique du même graphe. Le message annonçait « graine 4242 » partout.
    Les quatre cas rendent désormais `0.188704993`, sans un échantillon d'écart.
  - **Le bruit se refait de la graine à chaque frappe rendue** (G1-A, `src/audio/bruit-percussion.ts`), par la
    recette de Tone et ses briques publiques. C'est le son du premier rendu d'avant, au bit près : aucune
    empreinte enregistrée ne change, ni la base complète ni les exemples livrés.
  - **Une « Graine » va jusqu'aux percussions** (G2-A) dans « Éclaircir », « Cercle pulsant » en mode
    « Rythme » et « Déplacement de Cantor » sur sa sortie « Audio » : elle n'y fixait que les notes.
  - **Vingt-cinq composants sans réglage « Graine » ne changent plus de son à chaque lancement**, dont
    « Rythme euclidien », « Batterie synthétique », « Écho de notes », « Point d'écoute séquence » et les fins
    de boucle par voix. Ils prennent la graine fixe que le rendu d'un fichier MIDI employait déjà. En échange,
    leur caisse claire et leur clap ne varient plus d'un lancement à l'autre.
  - **`Math.random` n'est plus remplacé nulle part** : `avecHasardSeme` part, avec l'exception que
    `hasard-couverture.test.ts` lui accordait.

### Added

- **DEUX GARDES POUR LA GRAINE DES PERCUSSIONS.** Décision G3-A de Fabien (2026-12-20). Les bases
  d'empreintes et `graines-tenues` rechargent la page à chaque mesure, et ne pouvaient pas voir ce défaut.
  - `src/audio/bruit-percussion.test.ts` rend la graine A, puis la B, puis la A, sans rien recharger, et
    refuse un seul échantillon d'écart. `src/plugins/graine-des-percussions.test.ts` le fait sur huit
    composants, et vérifie que la « Graine » des trois qui en ont une change bien la caisse claire.
  - **La graine du rendu de batterie est obligatoire à la compilation** : cinq appels sur sept l'avaient
    oubliée.
  - **« Résultante (Schillinger) » entre dans la base complète** : sa déclaration « non reproductible » n'a
    plus lieu d'être.
  - **Vu rouge** : l'ancien rendu remis (8 864 échantillons différents par canal pour la caisse claire, 4 454
    pour le clap), le bruit gardé d'un rendu à l'autre, le décalage tiré de `Math.random`, une suite commune à
    toutes les voix, et la graine oubliée à chacun des trois composants.
  - **Vérifié** : `npx tsc -b` et `npx oxlint` sans erreur. Passe complète de Vitest : 17 663 cas verts et cinq
    rouges, tous sur une limite de temps pendant que deux autres passes occupaient la machine ; leurs quatre
    fichiers, repassés seuls, sont verts (79 cas). Dans Chromium : 33 composants rendus trois fois de suite
    dans une même page, aucun échantillon d'écart et aucun tirage ; douze empreintes de la base complète et
    dix exemples livrés, inchangés. Electron n'a pas été lancé.
