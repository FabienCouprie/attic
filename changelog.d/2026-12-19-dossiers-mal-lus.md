### Added

- **L'AIFF SE LIT.** Décision de Fabien du 2026-12-19 : « les lire vraiment ». « Début de boucle
  collection » annonçait les `.aif` et les `.aiff`, et le décodeur du navigateur les refuse
  (`Unable to decode audio data`). Attic les décode lui-même (`src/audio/aiff.ts`) :
  - **ce qui se lit** : sans compression, en 8, 16, 24 ou 32 bits et en flottant de 32 ou 64 bits, dans
    les deux ordres d'octets, à toute fréquence. Un AIFF compressé se met en erreur en nommant son codage ;
  - **où** : aux deux points par lesquels passe tout décodage (`src/audio/io.ts`,
    `src/audio/frequence-source.ts`), donc dans « Entrée audio », dans un fichier posé sur le canevas et
    dans un lot sur un dossier ;
  - **à l'écoute** : l'élément audio du navigateur refuse aussi l'AIFF. Le lecteur lui donne alors le même
    son en WAV (`src/ui/source-ecoutable.ts`, `versionEcoutable` du domaine audio).

### Fixed

- **« FABRIQUER UN CORPUS (FIN) » EN MUSICXML ÉCRASAIT UN FICHIER DÉJÀ LÀ**, réglé sur « Erreur ». Il
  demandait la liste du dossier de sortie sans nommer d'extension, et le pont ne rend alors que l'audio et
  le MIDI : la partition présente n'était pas vue. Il demande maintenant l'extension qu'il écrit.
- **« DÉBUT DE BOUCLE COLLECTION » NE TROUVAIT NI LES `.wave`, NI LES `.aif`, NI LES `.aiff`**, pour la même
  raison. Les extensions de chaque début sont toujours demandées au pont.
- **UN DÉBUT DE COLLECTION RANGÉ DANS UN OUTIL NE MENAIT AUCUN LOT.** Le plan se faisait sur les nœuds du
  canevas, où un outil n'en est qu'un, et la fin répondait « Aucun lot en cours ». Il se fait sur le graphe
  aplati, comme celui des autres boucles (`src/ui/moteur/pilotes.ts`).
  - **Gardes** : `src/audio/aiff.test.ts`, sur des fichiers écrits par libsndfile 1.2.2 ;
    `src/plugins/lot-types.test.ts` et `src/plugins/fabriquer-corpus.test.ts`, sur un vrai dossier et le
    vrai listage du processus principal ; `src/plugins/boucles-de-collection.test.ts`, qui compare chaque
    graphe groupé en outil à lui-même avant ; `src/ui/lecteur-audio.test.ts` ;
    `tests-e2e/dossiers-mal-lus-dans-application.spec.ts`, dans Electron.
  - **Vérifié** : chaque essai rouge avant, vert après ; les trois cas d'Electron tombent sur la
    construction d'avant (rien d'écrit, partition écrasée, AIFF refusé) et passent sur celle-ci ; huit
    codages d'AIFF d'une seconde, menés en lot dans l'application, rendent le son du WAV à 3,1e-5 près, et
    à 7,8e-3 en 8 bits, qui est son pas ; `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète de
    17 078 cas verts ; six cas hors de leur limite de temps, la machine chargée par d'autres passes, et deux
    fichiers non joués, dont un faute de son modèle ; tous rejoués verts seuls (146 cas).
