### Security

- **UNE GARDE TIENT QUE LE PROCESSUS PRINCIPAL NE ROUVRE AUCUNE PORTE QUE LA LISTE DE SÉCURITÉ
  D'ELECTRON DEMANDE DE GARDER FERMÉE.** Décision D6-A de Fabien du 2026-12-13 (« Oui, A »). Aucun
  code ne change : relevé ce jour-là, aucun de ces réglages n'est posé dans `electron/`, mais rien
  ne l'empêchait.
  - **`electron/reglages-surs.test.ts`** (neuf, 7 cas) lit chaque `electron/*.cjs`, commentaires
    ôtés. Il complète la garde de `navigation-et-pont.test.ts`.
    - Réglages d'une fenêtre refusés : `webSecurity: false`, `allowRunningInsecureContent`,
      `experimentalFeatures` et `nodeIntegrationInWorker` à `true`, tout `enableBlinkFeatures`,
      `contextIsolation: false`. Toute fenêtre préchargée doit écrire `contextIsolation: true`.
    - Commutateurs de Chromium qui affaiblissent la sécurité : aucun n'est nommé. Un seul module
      en pose (`affichage-linux.cjs`), et sa liste fermée ne rend que `ozone-platform`.
    - Aucun gestionnaire `certificate-error` ni `setCertificateVerifyProc`.
    - Aucun schéma déclaré avec `bypassCSP: true`.
  - **Vu rouge** : sept défauts plantés puis retirés font chacun tomber au moins un cas :
    - `webSecurity: false` ;
    - `contextIsolation: false` ;
    - `enableBlinkFeatures` ;
    - `no-sandbox` dans la liste d'affichage ;
    - un commutateur posé dans `main.cjs` ;
    - un gestionnaire `certificate-error` ;
    - `bypassCSP: true`.

    Témoin inverse : les mêmes réglages écrits en commentaire laissent la garde verte.
