### Security

- **UN COMPOSANT INSTALLÉ NE PARLE PLUS AU MOTEUR.** Décision D15-A de Fabien du 2026-12-14
  (« Oui, A »). Le code d'un composant installé tourne dans le cadre isolé, et le retour de son run
  passait tel quel au moteur. Il pouvait donc employer le canal fait pour les composants livrés, et
  faire poser des nœuds réglés sur le canevas. Le retour est désormais filtré à la frontière
  (`src/core/retour-du-cadre.ts`) :
  - **seuls passent** `valeurs`, `message`, `erreur`, `affichage` et `designe`, chacun dans sa
    forme ;
  - **le canal `moteur` et tout champ inconnu sont jetés**, et le journal le dit une fois par
    composant ;
  - les composants livrés gardent le canal.
  - **Gardes** :
    - `src/core/retour-du-cadre.test.ts` : le filtre, et l'exécuteur d'un composant installé qui le
      traverse ;
    - `tests-e2e/retour-des-noeuds-installes.spec.ts`, dans l'application construite et dans
      `npm run test:electron` : un composant installé qui demande une pose ne pose rien. Son message
      paraît, ce qui montre que le retour a traversé.
