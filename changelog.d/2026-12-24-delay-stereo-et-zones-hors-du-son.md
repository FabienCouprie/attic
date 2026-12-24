### Fixed

- **L'ÉCHO DU « DELAY STÉRÉO » S'ÉTEINT SUR TOUTE LA COURSE DE SA RÉINJECTION.** Relevé par la seconde revue du 2026-12-24,
  demandée par Fabien (« refait une passe revue qualité »). Dès 80 % de réinjection, l'écho grossissait au lieu de
  s'éteindre : le passe-bas posé dans la boucle, laissé au Q par défaut de Web Audio, amplifie de 1,96 dB vers 6,2 kHz, et
  repassait à chaque tour. Dans l'application, à 95 %, la crête du son d'essai montait à 1 464 ; elle reste à 0,45.
  - **Ce qui change.** Le filtre qui tourne dans la boucle est un Butterworth, qui n'amplifie nulle part (`appliquerDelay`,
    `src/audio/effets-temporel.ts`). La première répétition garde son timbre, au bit près ; les suivantes perdent la bosse
    qu'elles accumulaient. Aux réglages d'ouverture, 40 % de réinjection, le niveau efficace bouge de quatre
    dix-millièmes, et la crête pas du tout.
  - **Les autres effets à boucle** ont été menés à leur maximum sur une seconde de bruit : aucun ne grossit.

- **UNE ZONE TRAÎNÉE JUSQU'AU BOUT DU SON NE FAIT PLUS TOMBER « EXTRAIRE ZONES ».** Même revue. Dans le « Sélecteur
  multi-zones », une sélection déplacée vers la droite pouvait commencer là où le son finit. La zone ajoutée ne contenait
  rien, et « Extraire zones (sélecteur) » tombait sur « Invalid length: 0 ».
  - **Ce qui change.** La sélection s'arrête aux deux bords du son, sans changer de durée
    (`src/vues-domaine/selection-onde.ts`). Des zones toutes après la fin, tracées sur un son plus long, se disent.

- **« EXTRAIRE ZONES » NE CHANGE PLUS LES ZONES DU SÉLECTEUR.** Même revue ; relevé et signalé dès le 2026-12-12. En mode
  « Zones non sélectionnées », deux zones qui se recouvrent étaient réunies en écrivant dans la première, qui est celle du
  sélecteur : les autres composants branchés sur la même sortie lisaient ensuite une zone agrandie.
  - **Ce qui change.** `fusionnerZones` rend des zones neuves (`src/audio/zones.ts`).

- **LE MAXIMUM D'UN DESCRIPTEUR SE CALCULE AUSSI SUR UN SON LONG.** Même revue. « Agrégation » à « Maximum » et la rugosité
  étalaient une valeur par trame dans un seul appel, qui déborde la pile au-delà de 125 000 : au pas le plus fin, un son
  de trois minutes tombait sur « Maximum call stack size exceeded ».
  - **Ce qui change.** Une boucle (`rangDuPlusGrand`, `src/audio/descripteurs-valeurs.ts`).
  - **Rien ne dépend du système** pour ces quatre corrections : le calcul est le même sous Windows et sous Linux.
  - **Gardes** : `src/audio/delay-boucle.test.ts`, 3 cas, `src/audio/descripteurs-valeurs.test.ts`, 2 cas,
    `src/vues-domaine/selection-onde.test.ts`, 4 cas, et un cas de plus dans `src/audio/zones.test.ts` et dans
    `src/plugins/montage.test.ts`, tous rouges sur le code d'avant là où il avait tort. Huit fautes plantées une à une, chacune
    vue rouge. L'empreinte du delay est mise à jour dans `tests-e2e/empreintes.json`.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète sous Linux, 1 337 fichiers, 18 698 cas passés
    et 76 sautés ; quinze cas tombent, et tombent aussi sur `master` dans le même conteneur. Dans l'application : le delay
    à 0, 40 et 95 % de réinjection, avant et après, et une sélection traînée au-delà du bord droit, qui finissait à 2,47 s
    d'un son de 2 s et s'arrête à sa fin.
