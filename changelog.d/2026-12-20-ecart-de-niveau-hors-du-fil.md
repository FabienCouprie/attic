### Fixed

- **LA PASTILLE D'ÉCART DE NIVEAU NE FIGE PLUS L'APPLICATION APRÈS UN LONG SON.** Demande de Fabien du 2026-12-20
  (« Les deux remèdes »). Le moteur mesure, après chaque nœud qui reçoit et rend du son, de combien il en a changé
  le niveau, et cette mesure tenait le fil de la page : 750 ms pour un son de 3 min 56 en stéréo, entrée et sortie,
  relevé au profileur de Chromium. C'était le gel de 0,9 s laissé par le port « Audio » des composants à séquence,
  que la mesure payait sur le « Point d'écoute » qui le suit.
  - **Un son rendu tel quel n'est plus mesuré** : quand chaque entrée audio d'un nœud est le tampon même qu'il rend,
    l'écart vaut zéro. Un silence rendu tel quel dit donc zéro au lieu de rien ; la pastille, qui ne paraît qu'à
    un décibel, n'en montre pas davantage.
  - **Un long son se mesure hors du fil**, par le même calcul dans un ouvrier, au-delà d'un million d'échantillons
    (une douzaine de secondes de stéréo, entrée et sortie). Ses voies partent en copies faites par tranches, en
    rendant la main, puis cédées à l'ouvrier : laissées à la copie de `postMessage`, elles tenaient encore le fil
    196 ms. Sous le seuil, la mesure se fait sur le fil, en moins de 20 ms.
  - **Mesuré dans Electron**, plus long gel de la fenêtre avant et après. Port « Audio » de « Transposition de
    séquence » vers un « Point d'écoute », 5 531 notes : 0,88 s puis 0,28 s, le gel d'après le rendu ayant disparu.
    « Amplificateur » à −6 dB sur le son du « Lecteur MIDI » : 2,71 s puis 1,96 s pour 3 min 56, 1,66 s puis 1,22 s
    pour 2 min 17, 0,22 s puis 0,14 s pour 20 s. Ce qui reste est le calcul de l'« Amplificateur » lui-même, d'après
    le profileur, où la mesure n'apparaît plus.
  - **Les pastilles et les sons sont les mêmes** sur ces quatre cas, au bit près pour les sons.
  - **Garde** : `src/plugins/ecart-niveau-hors-du-fil.test.ts`, qui compare l'écart rendu par l'ouvrier à celui de
    la mesure d'un seul tenant, au bit près, et vérifie que le son du nœud n'est pas cédé ; un cas de
    `src/core/execution-retour.test.ts`, où l'écart répond plus tard ; dans l'application,
    `tests-e2e/ecart-de-niveau-dans-application.spec.ts`, que `src/docs/couverture-empreintes.test.ts` exige de
    l'ouvrier, vue rouge sur un millième ajouté au premier échantillon qu'il reçoit. Dix morceaux de la correction,
    défaits un à un, font chacun tomber un essai au moins.
  - **Vérifié** : `npx tsc -b` et `npx oxlint` sans erreur ; passe complète en 595 s, 17 773 cas verts. Un seul rouge,
    `electron/chemin-de-modele.test.ts`, qui copie un modèle Whisper de `public/oonx/`, absent de l'arbre de travail
    parce que git l'ignore.
