### Added

- **LA BOUCLE PAR CRÉNEAU SE REFERME SUR LES TROIS TYPES, ET LE MIDI A SA BOUCLE PAR CANAL.** Demande de
  Fabien du 2026-12-19 : « Les trois types doivent bénéficier des mêmes boucles », avec « une attention
  soutenue aux boucles imbriquées de différents types ». Quatrième et dernier lot, quatre composants
  (582 → 586) :
  - **« Début de boucle par canal MIDI »** exécute le graphe une fois par canal qui porte des notes, avec
    l'instrument, les contrôleurs et le tempo de chacun ;
  - **« Fin de boucle par canal MIDI »** les réunit dans un seul fichier. Une passe que la chaîne a réécrite
    sur le canal 1 revient sur celui dont elle est partie ; la batterie reste au canal 10 ;
  - **« Fin de boucle par créneau MIDI »** pose chaque passe à son créneau dans un fichier à un seul tempo,
    pliée à sa durée ou non, sur des pistes partagées ou une par créneau ;
  - **« Fin de boucle par créneau audio »** additionne les passes, chacune à son créneau. « Plier » y est à
    « Non » par défaut : étirer un son l'abîme un peu, et une résonance dépasse presque toujours son créneau.
  - **« Contenu compté depuis »**, sur les deux fins par créneau neuves, dit si la chaîne part de zéro ou joue
    déjà à l'instant du créneau. « Automatique » le reconnaît sur l'ensemble des passes, et le message le dit.
  - **Une passe en échec ne perd pas les autres** : ces trois fins réunissent ce qui a été rendu, et nomment
    le canal ou le créneau manquant.

### Changed

- **UN DÉBUT PAR CRÉNEAU PEUT AVOIR PLUSIEURS FINS**, de types différents ou non. Chaque fin garde ce qu'elle a
  recueilli (`src/plugins/boucleSequencesGlobal.ts`) : d'une seule liste pour toutes, la dernière à passer
  écrasait les autres.

### Fixed

- **DEUX BOUCLES PAR CRÉNEAU L'UNE DANS L'AUTRE PERDAIENT DES NOTES.** Chaque début prenait toutes les fins de
  sa sorte, et la fin du dehors recueillait des morceaux : trois créneaux de deux rendaient cinq notes au
  lieu de six. Une fin relève maintenant d'un seul début, comme des parenthèses.
- **UNE BOUCLE PAR VOIX PLACÉE À LA SUITE D'UNE BOUCLE PAR CRÉNEAU NE RENDAIT QU'UNE VOIX SUR TROIS.** Chacune
  passait pour contenir l'autre. Le début qui reçoit ce que l'autre boucle produit est maintenant mené par
  elle (`src/plugins/plan-des-passes.ts`).
  - **Gardes** : `src/plugins/boucles-par-canal-et-creneau.test.ts`, qui mène ces boucles par le vrai moteur,
    seules, emboîtées, à la suite, dans un méta et en échec ; `src/plugins/plan-des-passes.test.ts` ;
    `src/audio/boucle-midi-canaux.test.ts`, `boucle-midi-creneaux.test.ts` et `boucle-audio-creneaux.test.ts`.
    Treize corrections ont été défaites une à une, et chacune a fait rougir au moins un cas.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète de 17 207 cas verts et un rouge, la
    corde pincée de `src/audio/tone-synths.test.ts`, que ce lot ne touche pas et qui a passé aux deux passes
    d'avant et dix-huit fois seule ; vingt-sept essais verts dans l'application, dont l'épreuve de complexité du
    graphe, inchangée, et les lots sur un vrai dossier dans Electron.
