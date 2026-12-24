### Security

- **UN SCRIPT PYTHON OU JULIA S'EXÉCUTE SEUL DANS UN DOSSIER NEUF, SOUS UN NOM QU'ON NE PEUT PAS PRÉVOIR.** Relevé par la
  revue du 2026-12-24, dont Fabien a demandé la correction (« Corriger les 12 constats »). Une fois autorisé, le script
  s'écrivait dans le dossier temporaire commun, sous `attic-script-<millisecondes>.py`, puis s'exécutait de là.
  - **Ce que cela permettait, mesuré.** Deux scripts lancés dans la même milliseconde partageaient le fichier : les deux
    fenêtres exécutaient le second. Un lien symbolique posé d'avance sous ce nom faisait écrire le script au travers, dans
    un autre fichier de la personne. Et Python cherche ses modules d'abord dans le dossier du script : sur un poste partagé,
    un `numpy.py` posé là par un autre compte passait avant le vrai.
  - **Ce qui change.** Le script a son dossier, `attic-script-XXXXXX/`, créé pour lui et pour ce compte seul, puis effacé
    (`ecrireScriptTemporaire`, `electron/temporaires.cjs`). Les réglages `dossierTemporaire` et `temporairesLaisses` valent
    pour lui comme avant.
  - **Ce qu'un script écrit à côté de lui part avec lui.** Un fichier posé dans le dossier de `__file__` restait dans le
    dossier temporaire. Les sorties passent par les variables `ATTIC_OUTPUT_…`, qui ne changent pas.
  - **Windows et Linux** : le dossier temporaire de Windows est propre à chaque compte, et seul le premier cas s'y
    produisait. Sous Linux, `/tmp` est commun.
  - **Gardes** : `electron/script-dans-son-dossier.test.ts`, quatre cas, tous rouges sur le code d'avant.

### Fixed

- **UN ENREGISTREMENT COUPÉ NE DÉTRUIT PLUS LE PAQUET, LE SON OU LE FILM QU'IL REMPLAÇAIT.** Même revue. « Exporter le projet
  avec ses données (.attic) » et l'enregistrement d'un son ou d'une vidéo écrivaient sur la destination même : un disque
  plein, ou un arrêt d'Attic en cours d'écriture, laissait un fichier tronqué, et la version d'avant était perdue.
  - **Ce qui change.** Ce canal passe par `ecrireSurement`, comme les projets depuis le 2026-12-12 (D18-A) : le contenu
    s'écrit à côté, puis prend le nom d'un coup. Un temporaire laissé par un arrêt brutal s'efface au lancement suivant.
  - **Garde** : un cas de plus dans `electron/ecriture-sure.test.ts`, rouge sur le code d'avant.

- **« RECOUVREMENT » À ZÉRO ARRIVE AU MOTEUR DES CHANSONS.** Même revue. Le réglage va de 0 à 128 trames, mais zéro était tenu
  pour absent, et le moteur prenait alors son propre défaut, 64 : régler zéro donnait plus de recouvrement que le défaut du
  nœud, 32.
  - **Ce qui change.** `--vae-overlap 0` part avec la commande (`drapeauxDesTuiles`, `electron/acestep.cjs`). Le moteur
    l'accepte : lu dans sa source à la version livrée (`tools/ace-synth.cpp`, `src/vae.h`), non écouté, faute de modèle.
  - **Garde** : deux cas de plus dans `electron/acestep-sortie.test.ts`.

- **F12 OUVRE LES OUTILS DE DÉVELOPPEMENT DANS LA PREMIÈRE FENÊTRE AUSSI.** Même revue. L'écouteur se posait après elle, et
  n'agissait que dans les fenêtres ouvertes ensuite. Il se pose désormais avant.
  - **Garde** : un cas de plus dans `tests-e2e/navigation-et-pont-dans-application.spec.ts`, que l'intégration continue mène
    sur l'application construite, rouge sur le code d'avant (« F12 est sans effet »).
  - **Vérifié**, les quatre corrections ensemble : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète sous Linux,
    1 332 fichiers, 18 663 cas passés et 76 sautés ; quatorze cas tombent, et tombent aussi sur `master` dans le même
    conteneur. Dans l'application construite : un script Python autorisé puis exécuté, F12, la seconde fenêtre et son pont,
    le rechargement, le dépôt d'un fichier et l'impression PDF.
