### Fixed

- **RETIRER UNE ENTRÉE D'UN OUTIL NE DÉPLACE PLUS LES CÂBLES DES AUTRES.** Relevé par la seconde revue du 2026-12-24, demandée
  par Fabien (« refait une passe revue qualité »). Les câbles de l'atelier nomment les ports d'un outil par leur rang : l'entrée
  retirée, ou seulement décâblée, faisait descendre toutes les suivantes. Son câble nourrissait la deuxième, celui de la
  deuxième la troisième, et rien ne le disait. De même pour les sorties.
  - **Ce qui change.** Chaque port garde son rang (`redériverMeta`, `src/core/meta.ts`). Un port retiré se ferme : il ne se
    montre plus, ni sur le nœud ni ailleurs, et ses câbles partent quand on sort de l'outil. Une entrée ajoutée ensuite prend
    un rang neuf, et n'hérite pas du câble d'une autre.
  - **Dans un projet enregistré**, un port fermé garde sa place dans la définition de l'outil, marqué `ferme`. Une version
    antérieure l'ouvre, et y montre le port sans rien qui y mène.

- **UNE ENTRÉE EXPOSÉE N'A QU'UN CÂBLE.** Même revue. Elle en acceptait deux à l'intérieur de l'outil, qui n'en garde qu'un par
  port : le second disparaissait en sortant, sans un mot.
  - **Ce qui change.** Le câble neuf remplace l'ancien, à l'écran, comme sur une sortie exposée
    (`src/ui/hooks/useConnexions.ts`).

- **UN OUTIL POSÉ DANS LUI-MÊME NE FIGE PLUS « LANCER ».** Même revue. Deux exemplaires de lui-même doublaient à chaque niveau,
  jusqu'à remplir la mémoire ; un outil ne se déplie plus qu'une fois dans lui-même (`aplatirGraphe`).

- **AUCUN OUTIL NE S'OUVRE PENDANT UN FILM DE L'APPLICATION.** Même revue. Le film repose à sa fin le graphe de son départ, et
  l'outil ouvert entre-temps le recevait à la place de son contenu. Ctrl+Z et l'ouverture d'un projet attendaient déjà la fin
  du film (D37-A) ; entrer dans un outil et en sortir l'attendent aussi (`src/ui/hooks/useMetaComposants.ts`).

- **UNE NOTE REPRISE AVANT SON RELÂCHEMENT RESTE DANS LA PRISE MIDI.** Même revue. Deux canaux, ou deux claviers réunis, tiennent
  la même hauteur à la fois, et la seconde frappe effaçait la première. Elle se clôt là où la suivante commence
  (`src/ui/captures-en-cours.ts`).
  - **Rien ne dépend du système** pour ces cinq corrections : le calcul est le même sous Windows et sous Linux.
  - **Gardes** : `src/ui/ports-des-outils.test.ts`, 13 cas, `src/ui/hooks/un-cable-par-entree-exposee.test.ts`, 3 cas, deux cas
    de plus dans `src/core/meta.test.ts`, un dans `src/ui/captures-en-cours.test.ts`, un dans
    `src/ui/hooks/outil-pendant-un-film.test.ts`, et un dans l'application, `tests-e2e/ports-des-outils-dans-application.spec.ts`,
    rouges sur le code d'avant là où il avait tort. Dix-neuf fautes plantées une à une, chacune vue rouge.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète sous Linux, 1 347 fichiers, 18 774 cas passés et
    70 sautés ; quinze cas tombent, et tombent aussi sur `master` dans le même conteneur. Dans Chromium : trois sources sur un
    outil à trois entrées, la première entrée retirée ; les deux autres câbles gardent la leur, séance rouverte comprise.
