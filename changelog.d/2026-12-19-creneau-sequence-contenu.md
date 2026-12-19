### Added

- **« FIN DE BOUCLE PAR CRÉNEAU » DIT D'OÙ SE COMPTE LE CONTENU, COMME SES SŒURS MIDI ET SON.** Décision de Fabien
  du 2026-12-19 : « Ajoute-le ». Une chaîne qui transforme la note que le début rend joue déjà à l'instant de son
  créneau, et cette fin la posait une seconde fois au début du sien : trois créneaux à 0, 2 et 4 s sortaient à
  0, 4 et 8 s, « Plier » à « Non », et sur « Oui » le silence de départ se pliait avec les notes.
  - **« Contenu compté depuis »** a les trois choix des deux autres fins : « Automatique », « Le début du
    créneau », « Le début de la pièce ». La même chaîne tombe alors aux mêmes instants en séquence, en MIDI et
    en son, et le message dit le compte retenu quand il part du début de la pièce ;
  - **rien ne change dans un graphe existant** : le défaut est « Le début du créneau », ce que cette fin a
    toujours fait, et non « Automatique » comme sur les deux autres. L'épreuve de complexité du graphe, qui
    emploie cette boucle, garde sa durée et ses notes ;
  - **« Plier » n'étire que la passe**, jamais le silence qui la précède, et une note partie un peu en avance ne
    joue pas avant le début de la pièce.
  - **Gardes** : `src/plugins/boucle-creneau.test.ts`, l'ancien compte compris ;
    `src/plugins/boucles-par-canal-et-creneau.test.ts`, qui mène les trois types côte à côte et un créneau dans
    un autre ; `tests-e2e/boucles-imbriquees-dans-application.spec.ts`, dans l'application.
    Sept corrections ont été défaites une à une, et chacune a fait rougir au moins un cas.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète de 17 215 cas verts, aucun rouge ;
    quinze essais verts dans l'application.
