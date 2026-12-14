### Security

- **LE NAVIGATEUR DU SYSTÈME NE S'OUVRE, SANS QUESTION, QUE SUR LES ADRESSES QUE CITE ATTIC.**
  Décision D12-A de Fabien du 2026-12-14 (« Oui, A »). Un lien qui sort de l'application s'ouvre
  dans le navigateur du système. Avant, la page pouvait demander à l'ouvrir pour toute adresse,
  sans que la personne ait rien cliqué. Trois changements :
  - **Les hôtes que citent les favoris, les notices et l'aide s'ouvrent comme avant**
    (`electron/liens-externes.cjs`). Toute autre adresse web passe par la boîte d'Attic, qui
    montre l'hôte et attend « Ouvrir » : sans ce oui, rien ne s'ouvre. Une seule boîte à la
    fois. Une adresse qui n'est pas du web ne s'ouvre jamais.
  - **Les quatre chemins vers le navigateur passent par cette seule décision** : `window.open`,
    un lien qui fait quitter la page, le lien d'aide et la navigation refusée
    (`electron/main.cjs`, `electron/navigation-et-pont.cjs`). Le journal n'en note que l'hôte.
  - **Gardes** :
    - `electron/liens-externes.test.ts` : la décision, la boîte, et la liste des hôtes, recalculée
      depuis `src/`. Une adresse neuve citée sans entrer dans la liste fait tomber la garde ;
    - `tests-e2e/liens-externes-dans-application.spec.ts`, dans l'application construite et dans
      `npm run test:electron` : les trois chemins de la page vers un hôte non cité ouvrent la
      boîte, « Annuler » n'ouvre rien, « Ouvrir » ouvre. En témoins, un lien cité et l'aide
      s'ouvrent sans boîte.
  - `tests-e2e/navigation-et-pont-dans-application.spec.ts` répond à la boîte pour son hôte
    d'épreuve, que l'application ne cite pas.
