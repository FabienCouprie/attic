### Fixed

- **UN KOKORO DONT LE WORKER MEURT AVANT SA DEMANDE NE RESTE PLUS « EN COURS ».** « Kokoro TTS » et la voix française
  prenaient leur worker, attendaient l'inventaire des modèles, puis lui parlaient. Mort pendant cette attente, il n'avait
  aucune demande à fermer, et celle qui suivait partait vers un mort : le nœud attendait pour toujours, et la file avec lui.
  Trouvé à la lecture, jamais vu dans l'application. Le worker se prend maintenant après l'attente.
  - **Garde** : `src/plugins/arret-net-des-modeles.test.ts` tue le worker pendant l'inventaire, sur tous les nœuds à worker
    gardé qui n'ont qu'une demande ; rouge sur ces deux-là avant.
