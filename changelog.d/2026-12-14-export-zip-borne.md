### Security

- **L'EXPORT D'UN NŒUD EN .ZIP N'ÉCRIT PLUS QUE LÀ OÙ L'ON ÉCRIT.** Décision D11-A de Fabien du
  2026-12-14 (« Oui, A »). Toutes les écritures du pont passaient par les contrôles de l'écriture de
  fichier, sauf l'export d'un nœud en archive, qui prenait de la page son chemin de sortie et son
  dossier d'assets. Désormais :
  - **le chemin de sortie passe par les trois mêmes contrôles** : extension, dossier des exemples,
    racines. Il est aussi inscrit au journal des chemins. Un refus est dit à l'écran. La boîte
    d'enregistrement accorde déjà le dossier choisi : rien ne change à l'écran ;
  - **les assets se prennent par l'identifiant du nœud**, dans son dossier d'installation, et non
    plus dans un dossier que la page nomme ;
  - le handler quitte `electron/main.cjs` pour `electron/export-node-zip.cjs`.
  - **Gardes** :
    - `electron/export-node-zip.test.ts` : hors des racines, rien n'est écrit ni écrasé ; une
      extension exécutable et le dossier des exemples sont refusés ; un dossier nommé par la page
      n'est pas emballé ; un identifiant refusé exporte sans assets ;
    - `tests-e2e/export-zip-dans-application.spec.ts`, dans l'application construite et dans
      `npm run test:electron` : les mêmes refus, et deux témoins qui passent toujours, une racine
      déclarée et le fichier rendu par la boîte d'enregistrement.
