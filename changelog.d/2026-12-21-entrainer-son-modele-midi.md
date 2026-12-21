### Added

- **ON ENTRAÎNE SON PROPRE MODÈLE MIDI DANS L'APPLICATION, DE ZÉRO, PAR DES COMPOSANTS.** Demande de Fabien du
  2026-12-21 (« Il s'agit de donner à un utilisateur le moyen d'entraîner son modèle », puis « ok lance la
  réalisation »). Onze composants neufs, dans « Autres et lab », menu « Générateur de modèle ».
  - **Le corpus** : « Corpus d'exercice » fabrique des pièces par des règles, avec leur genre et trois phrases qui les
    demandent ; « Lire un corpus étiqueté » et « Écrire un corpus étiqueté » échangent un dossier fait d'une table
    lisible, `pieces.tsv`, et de fichiers MIDI ; « Réunir des corpus » en joint jusqu'à huit ; « Décrire un corpus »
    lit dans les notes le tempo, la mesure, le mode, l'instrument et la batterie, et compte ce que le corpus contient.
  - **Le partage est à l'écran** : « Partager un corpus » rend trois câbles, « Apprentissage », « Validation » et
    « Test », et montre ce que chaque part contient. Les versions d'une même œuvre ne se séparent pas.
  - **« Modèle à blanc » ne sait rien, et le reste.** « Apprentissage » en prend une copie, l'entraîne et l'enregistre
    sous le nom donné : autant de noms, autant de modèles, dans `modeles-midi`, sous le répertoire de travail. Un
    modèle appris peut servir de départ à un autre.
  - **Les deux courbes se dessinent pendant le calcul**, apprentissage et validation. « Arrêter » garde ce qui est
    appris, et le lancement suivant reprend au même pas ; l'apprentissage s'arrête de lui-même quand la validation
    remonte.
  - **« Éprouver un modèle »** lui donne les demandes de la part « Test », qu'il n'a jamais lue, et compte ce que ses
    notes tiennent, étiquette par étiquette, à côté de ce que le hasard tiendrait. **« Composer avec un modèle »** rend
    un MIDI d'après une demande en mots, et met côte à côte ce qui est demandé, compris et joué. **« Modèle appris »**
    reprend un modèle du disque.
  - **L'exemple « Mon premier modèle »** porte toute la démarche, de la fabrication du corpus à la pièce composée.
  - **Le calcul se fait sur la carte graphique**, par un moteur WebGPU écrit pour cela, sans dépendance neuve ; composer
    se fait sur le processeur.
  - **Mesuré** sur une RTX 2060, 1 500 pièces d'exercice et un modèle moyen de 1,9 million de poids : six passes en
    135 s, 58 demandes sur 60 tenues en entier ; quatre passes, de 26 à 53 selon le taux
    d'apprentissage, le mode étant ce qui s'apprend en dernier.
  - **Gardes** : `tests-e2e/apprentissage-moteur.spec.ts` compare la perte de la carte à celle du processeur, et chaque
    gradient à la pente mesurée ; `tests-e2e/composer-modele-dans-application.spec.ts` compare l'ouvrier au calcul dans
    le fil, à l'octet ; `tests-e2e/modele-midi-dans-application.spec.ts` joue l'exemple entier, l'arrêt et la reprise
    dans Electron ; les essais de `audio/apprentissage/`, `plugins/corpus-etiquete.test.ts`,
    `plugins/modele-apprentissage.test.ts` et `plugins/modele-usage.test.ts` tiennent le reste.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans rien de neuf ; passe complète de Vitest, 17 964 cas verts et un
    fichier, `electron/chemin-de-modele.test.ts`, faute d'une ressource que cet arbre n'a pas, vert une fois posée.
    Dans Electron : l'exemple entier (59 demandes sur 60), sa relecture au lancement suivant, l'arrêt et la reprise, et
    le même graphe sur 60 pièces et 200 passes, où la validation remonte et arrête le calcul.

- **UN COMPOSANT PEUT MONTRER CE QU'IL CALCULE PENDANT QU'IL CALCULE.** `ctx.montrer(donnees)` envoie à la vue du nœud
  ce qu'elle dessine en route (événement `enDirect` du moteur, `ui/en-direct.ts`) ; le résultat le remplace à la fin.

### Changed

- **L'APPLICATION DEMANDE LA CARTE GRAPHIQUE RAPIDE QUAND LA MACHINE EN A DEUX.** Choix E2 du plan, lancé par Fabien.
  Chromium prenait celle du processeur, et l'apprentissage y lisait 5 807 signes par seconde contre 47 353 sur la
  RTX 2060. L'option vaut pour toute l'application, affichage compris ; `--force_low_power_gpu` au lancement garde
  l'autre carte.

- **« FABRIQUER UN CORPUS (FIN) » GAGNE DEUX ENTRÉES**, « Étiquettes » et « Phrase » : une pièce fabriquée peut dire ce
  qu'elle est.

- **UN CHOIX DE L'INSPECTEUR QUI N'EST PLUS LÀ SE DIT « introuvable sur cette machine »**, et non « absente » : la liste
  porte maintenant des modèles aussi, et se relit à chaque ouverture pour montrer celui qu'on vient d'apprendre.
