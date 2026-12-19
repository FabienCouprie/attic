### Added

- **LES BOUCLES DE COLLECTION EXISTENT POUR LES TROIS TYPES.** Demande de Fabien du 2026-12-19 : « Les
  trois types doivent bénéficier des mêmes boucles », « y compris pour les boucles de collection ».
  Troisième lot, sept composants (575 → 582) :
  - **« Début de boucle collection MIDI »** exécute le graphe une fois par fichier MIDI d'un dossier ;
  - **« Fin de boucle collection MIDI »** écrit un fichier par passe, sous le nom de sa source ;
  - **« Fin de boucle collection MIDI, un seul fichier »** met les passes bout à bout, chacune gardant
    son tempo, ses canaux et ses instruments ;
  - **« Début de boucle collection de séquences »** lit un dossier de fichiers MIDI et de partitions
    MusicXML ;
  - **« Fin de boucle collection de séquences »** et sa variante **« un seul fichier »** écrivent en MIDI
    ou en MusicXML ;
  - **« Début de boucle collection par nombre »** fabrique une collection sans dossier de départ : tout
    ce qui alimente une fin de collection est recalculé à chaque pièce, générateur sans entrée compris.
  - Un début et une fin de types différents vont ensemble : un dossier de MIDI sort en dossier de sons,
    un dossier de sons en dossier de MIDI. Une boucle de graphe, par voix, par créneau ou par cercle se
    place dans le lot, quel que soit son type.

### Changed

- **LE PILOTAGE DES LOTS CONNAÎT LES QUATRE DÉBUTS ET LES SIX FINS** (`src/plugins/lotGlobal.ts`,
  `src/ui/moteur/pilotes.ts`). La conduite d'une fin est commune aux trois types : un fichier par passe
  dans `lot-fichier-par-passe.ts`, un seul fichier dans `lot-rassemblement.ts`.
- **UN SECOND DÉBUT DE BOUCLE COLLECTION LE DIT**, et se met en erreur. Il rendait le fichier du premier,
  et seule la console l'écrivait.
- **UN FICHIER ÉCRIT PAR LE LOT EN COURS N'EST JAMAIS REMPLACÉ**, même sous « Écraser » : deux sources dont
  les noms ne diffèrent que par l'extension donnent le même nom de sortie, et la seconde effaçait la
  première sans un mot. Deux fins « un seul fichier » réglées sur le même nom ne s'y mêlent plus.

### Fixed

- **UNE FIN DE COLLECTION PLACÉE APRÈS UNE BOUCLE PAR VOIX, PAR CRÉNEAU OU PAR CERCLE N'ÉCRIVAIT QU'UN
  MORCEAU**, audio compris : elle écrivait à la première passe de la boucle intérieure, puis refusait le
  résultat entier comme déjà présent. Elle attend maintenant la dernière.
- **DEUX FINS DE COLLECTION DANS UN MÊME GRAPHE MÊLAIENT LEURS JOURNAUX.** Chacune a le sien.
  - **Gardes** : `src/plugins/boucles-de-collection.test.ts`, qui mène des lots entiers par le vrai moteur
    sur un disque simulé, types mêlés et boucles dedans ; `src/plugins/lot-types.test.ts` ;
    `tests-e2e/boucles-de-collection-dans-application.spec.ts`, sur un vrai dossier dans Electron. Huit
    corrections ont été défaites une à une, et chacune a fait rougir au moins un cas.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète de 16 981 cas verts et un
    rouge, l'essai neuf à déclarer au contrat du pilote, déclaré depuis et rejoué avec 4 239 cas sur la
    base à jour ; les essais du lot audio, inchangés, verts dans l'application.
