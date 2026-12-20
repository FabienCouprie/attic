### Fixed

- **UNE PASSE EN ÉCHEC NE FAIT PLUS PERDRE LES AUTRES DANS « FIN DE BOUCLE PAR CERCLE », NI REPARTIR LA CHAÎNE DE
  ZÉRO.** Mesuré le 2026-12-20 par le vrai moteur, sur trois rotations d'une place : la dernière en échec, la fin ne
  rendait rien et n'en disait rien, les deux cercles réussis perdus ; la deuxième en échec, elle annonçait
  « 2 variations » sans dire laquelle manquait, et rendait deux fois le même cercle, la passe suivante étant repartie
  du cercle d'entrée. La fin passe maintenant par `src/plugins/fin-de-passes.ts`, comme celles par voix, par canal et
  par créneau :
  - **les variations réussies sont rendues, quelle que soit la passe en échec**, et le message nomme celle qui
    manque : « 2/3 variations · 16 places · sans résultat : variation 2 » ;
  - **la passe qui suit un échec repart du dernier cercle réussi**, décision de Fabien du 2026-12-20 : 1, 4, 7, 11, 13
    puis 2, 5, 8, 12, 14 dans le cas ci-dessus. Tant qu'aucune passe n'a réussi, c'est le cercle d'entrée ;
  - **un échec qui revient à chaque passe se dit d'un coup** : « sans résultat : variations 3 à 6 ». Une chaîne dont
    rien ne change d'une passe à l'autre échoue en effet à toutes les suivantes, puisqu'elles repartent du même cercle ;
  - **quand une passe rend plusieurs cercles**, parce qu'une boucle en contient une autre ou que l'entrée porte déjà
    une suite, le message compte à part les cercles et les passes : « 4 variations en 2/3 passes » ;
  - **au-delà de 256 passes, la suite est rendue aussi** : 300 variations rendaient « passe 256/300 » et le seul cercle
    de la dernière passe ; elles rendent « 256/300 variations » et leurs 256 cercles ;
  - **rien d'autre ne change dans un graphe sans échec** : mêmes cercles et mêmes messages, à chaque tour.
  - **Gardes** : `src/plugins/cercle-boucle-en-echec.test.ts`, dix-huit cas, dont les graphes sont menés par le vrai
    moteur, et dont les quatre cas sans échec passent aussi sur le code d'avant ;
    `tests-e2e/boucles-imbriquees-dans-application.spec.ts`, dans l'application, sur un échec qui n'y est pas simulé. Le
    code d'avant remis, les quatorze autres cas rougissent ; quinze fautes plantées une à une ont chacune fait rougir
    au moins un cas.
  - **Vérifié** : `npx tsc -b` vert, `npx oxlint` sans erreur, passe complète de vitest en 588 s, 1 226 fichiers et
    17 285 cas verts, aucun rouge. Dans l'application, les seize épreuves des boucles imbriquées et du graphe de
    complexité sont vertes, et le journal de `gestion_graphe_complexite` est identique dans ses trois scénarios.
