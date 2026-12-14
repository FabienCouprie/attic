### Security

- **LA PAGE, SES CADRES ET SES WORKERS NE JOIGNENT PLUS QUE CE DONT ILS SE SERVENT, ET EN LECTURE
  SEULE.** Décision D13-A de Fabien du 2026-12-14 (« Oui, A »), avec le filtre de la session pour
  les workers. Les adresses que la page pouvait joindre comptaient des hôtes dont elle ne se sert
  plus. Rien n'y bornait la méthode. Les workers n'y étaient pas soumis. Trois changements :
  - **Une seule liste des sorties** (`electron/sorties-de-la-page.cjs`) : Hugging Face, pour les
    modèles que le miroir local n'a pas, et le chemin des langues de Tesseract sur jsdelivr. Elle
    est tenue dans la politique de la page et du cadre des nœuds, et dans le filtre de la session,
    toujours armé, qui voit aussi les workers. tfhub, `storage.googleapis.com`, Kaggle et
    googleusercontent en sortent.
  - **Hors de la machine, seuls GET, HEAD et OPTIONS partent** : toute autre méthode est coupée,
    même vers un hôte de la liste. Le journal nomme l'origine coupée. Ollama, en local, garde la
    sienne.
  - **L'« URL modèle » de DDSP ne part que d'un point de contrôle publié** : tfhub.dev, kaggle.com,
    ou le dossier de Magenta sur `storage.googleapis.com` (`electron/hotes-telechargement.cjs`). Une
    autre adresse est refusée, avec un message qui le dit.
  - **Gardes** :
    - `electron/sorties-de-la-page.test.ts` : la liste, la règle des méthodes, l'ordre du filtre et
      le départ des téléchargements ;
    - `tests-e2e/sorties-de-la-page-dans-application.spec.ts`, dans l'application construite et
      dans `npm run test:electron` : les hôtes retirés sont refusés dans la page et dans le cadre,
      une écriture vers un hôte admis est coupée, un worker l'est aussi, et l'« URL modèle » ne
      part que d'une source publiée. Hugging Face et les langues de Tesseract restent joignables,
      en témoins.
  - `tests-e2e/csp-dans-application.spec.ts` fait chercher au worker de Vosk son modèle d'essai
    sur Hugging Face, qui est dans la liste.
