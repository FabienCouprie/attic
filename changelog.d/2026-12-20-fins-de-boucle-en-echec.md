### Fixed

- **UNE PASSE EN ÉCHEC NE FAIT PLUS PERDRE LES AUTRES DANS « FIN DE BOUCLE PAR VOIX » ET « FIN DE BOUCLE PAR
  CRÉNEAU ».** Mesuré le 2026-12-19 par le vrai moteur, sur trois passes : la dernière en échec, la fin ne rendait
  rien et n'en disait rien, les deux passes réussies perdues ; une autre en échec, elle annonçait « 2 voix
  réunies » sans dire laquelle manquait. Les deux fins passent maintenant par `src/plugins/fin-de-passes.ts`, comme
  la fin par canal MIDI et les fins par créneau MIDI et audio :
  - **ce qui a réussi est réuni, quelle que soit la passe en échec**, et le message la nomme : « 2/3 voix
    réunies · 4 notes · 1.00 s · sans résultat : voix 3 » ;
  - **une voix garde son nom quand une autre a échoué**, décision de Fabien du 2026-12-19 : la troisième sortait
    sous le nom « Voix 2 », celui de la manquante. Elle reste « Voix 3 », et les numéros se suivent sans trou ;
  - **au-delà de 256 passes, la réunion se fait aussi** : 300 créneaux rendaient « passe 256/300 » et la seule note
    de la dernière passe ; ils rendent « 256/300 créneaux remplis » et leurs 256 notes ;
  - **rien d'autre ne change dans un graphe sans échec** : mêmes notes, mêmes voix, même durée, même message. Une
    voix ou un créneau que la chaîne vide sans échouer se retire toujours sans être nommé.
  - **Gardes** : `src/plugins/fins-de-boucle-en-echec.test.ts`, qui mène les deux boucles par le vrai moteur, seules
    et emboîtées, et dont les cas sans échec passent aussi sur le code d'avant ; `src/plugins/boucle-creneau.test.ts`
    pour la borne de passes ; `tests-e2e/boucles-imbriquees-dans-application.spec.ts`, dans l'application, l'échec
    n'y étant pas simulé. Le code d'avant remis, quatorze cas rougissent ; treize fautes plantées une à une ont
    chacune fait rougir au moins un cas.
  - **Trouvé par `tests-e2e/journal-de-passe.spec.ts`** : dans deux boucles emboîtées, la fin du dehors attendait le
    dernier tour du dedans et disait « passe 2/2 » là où elle réunissait déjà. Le son final était le même, pas ce
    que l'aval montrait entre deux tours. Ces deux fins réunissent de nouveau à chaque tour, et un cas le tient.
  - **Vérifié** : passe complète de vitest, 17 261 cas verts et un seul fichier rouge sur 1 235,
    `electron/chemin-de-modele.test.ts`, faute de deux fichiers de modèle hors du dépôt, et vert une fois qu'ils y
    sont. Après la retouche des boucles emboîtées, 13 fichiers de boucles et leurs 204 cas. Dans l'application, 17
    épreuves vertes ; le journal de `gestion_graphe_complexite` est identique dans ses trois scénarios.
