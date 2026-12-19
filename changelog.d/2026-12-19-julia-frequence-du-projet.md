### Fixed

- **« JULIA PROCESSOR » DONNE AU SCRIPT LA FRÉQUENCE DU PROJET.** Sans son d'entrée, `ATTIC_SAMPLE_RATE` valait
  toujours 44 100 : dans un projet à 48, 88,2 ou 96 kHz, le script fabriquait son son à 44,1 kHz, et Attic le
  convertissait ensuite. Il reçoit maintenant la fréquence du projet. Avec un son d'entrée, il reçoit celle de
  ce son, comme avant. Décision T13-A.
  - **Un projet à 44,1 kHz ne change pas.**
  - **Vu rouge** : `src/plugins/frequence-des-scripts.test.ts` lit la fréquence envoyée au script par les deux
    nœuds de script, aux quatre fréquences de projet. Trois de ses dix cas échouaient avant la correction, tous
    sur Julia.
