### Fixed

- **RELANCER ATTIC PENDANT QU'IL FINIT DE SE FERMER NE SE PERD PLUS.** Décision D55-A de Fabien du
  2026-12-14.
  - **Avant, mesuré dans Electron** sur l'application construite, profil jetable, relance 300 ms après
    la disparition de la fenêtre. Quand la sortie est retenue, comme `arreterALaSortie` la retient le
    temps de tuer les travaux en cours, le second lancement passait la main à l'instance qui sortait
    et s'arrêtait en 0,36 s. Cette instance créait une fenêtre neuve, visible, qui reprenait la
    séance ; la sortie, en reprenant, la refermait, et plus aucune Attic ne tournait. Une relance
    arrivée après la sortie, ou pendant la fin du processus après `quit`, démarrait normalement.
  - **Le correctif.** `electron/instance-unique.cjs` tient la sortie ouverte dès `before-quit`. Un
    second lancement qui arrive alors ne crée plus de fenêtre : l'instance demande `app.relaunch()`,
    une seule fois, et finit de sortir ; Electron lance une instance neuve une fois sortie. Une
    fermeture de fenêtre retenue pour sauvegarder retarde la sortie sans jamais l'annuler.
  - **Après, mesuré par la même sonde** sur l'application construite avec le correctif. L'instance qui
    sort ne crée aucune fenêtre, écrit « second lancement pendant la sortie : Attic sera relancée une
    fois sortie », et sort à 6,1 s ; une instance neuve démarre alors sur le même profil, et son
    journal suit la fin propre de la séance (« démarrage », « fin de séance », « démarrage »). Sa
    fenêtre n'a pas été vue par la sonde, qui ne la pilote pas : seul son démarrage est lu.
  - **Tenu par** `electron/instance-unique.test.ts` (3 cas de plus) : hors de la sortie, la fenêtre
    revient et rien n'est relancé ; pendant la sortie, une relance est demandée sans créer ni montrer
    de fenêtre ; deux relances pendant la même sortie n'en demandent qu'une.
  - **Preuve rouge.** Sans le cas de la sortie, les deux cas visés tombent ; sans la garde d'une
    seule relance, le dernier tombe. Fautes retirées, vérifié.
