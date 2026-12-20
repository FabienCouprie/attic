### Fixed

- **LA BASE DES JOURNAUX DE PASSE RATTRAPE MASTER, SUR DIX EXEMPLES.** Demande de Fabien du 2026-12-20 (« Oui,
  réinscrire »). Sur master, `npm run test:journal-de-passe` tombait sur 25 des 87 scénarios : quatre commits voulus
  avaient changé des durées et des niveaux sans relever cette base, qui ne tourne pas en intégration continue.
  - **Le silence final retiré** (`613cbe17`, 2026-12-16), 73 lignes : `deux-sons-deux-roles`,
    `un-echo-en-boucle-et-un-instrument`, `un-son-projete-en-microtonal`, `un-tango-a-deux-sons-compose`,
    `une-partition-pour-deux-timbres` et `une-valse-a-la-soundhelix`. « 5 notes · 3,50 s » devient « 5 notes ·
    3,40 s », et les niveaux mesurés sur ces sons bougent de moins de 0,14 dB.
  - **Le niveau des réverbérations harmonisé** (`fa8100f9`), 33 lignes : `canon-de-proportions`,
    `composer-un-tango`, `groove-etire-et-tourne` et `un-tango-a-deux-sons-compose`. La réverbération de
    `composer-un-tango`, qui perdait 4,8 dB, n'en perd plus que 0,3.
  - **Une seule zone par touche d'instrument** (`396f68b4`), 2 lignes : le niveau de « banque » dans
    `un-echo-en-boucle-et-un-instrument`, que `613cbe17` avait déjà changé.
  - **La fin des notes brèves** (`94b43eba`), 2 lignes : le niveau de « mix » dans `compositeur-sur-une-pulsion`,
    de 11,898 à 11,897.
  - **Chaque cause est mesurée** : les exemples rejoués juste avant les changements du 2026-12-16 rendent la
    base à la lettre, et chaque ligne bascule au commit cité. Le limiteur (`43c37332`), l'ordre des câbles et les
    fins de boucle en échec ne changent aucune ligne.
  - **Ce qui change dans la base** : 110 lignes, toutes au même rang. Aucune écriture de plus ni de moins, aucun ordre
    changé, et les 19 autres exemples restent intacts.
  - **Vérifié** : chaque exemple réinscrit seul par `EXEMPLE=`, stable sur trois passes ; le journal entier relu sans
    écrire, 87 scénarios identiques sur 87, sur master à la PR 801 (31,7 min) puis à la PR 806 (29,6 min).
    `npx tsc -b` vert ; `npx oxlint` sans erreur.
