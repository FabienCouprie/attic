### Security

- **LE PLAN D'UNE CHANSON NE NOMME SON DÉBRUITEUR QUE PAR UN NOM DE FICHIER.** Décision D19-A de Fabien
  du 2026-12-21 (« Oui, A »). Les nœuds de chanson d'ACE-Step reçoivent leur plan sur une entrée, donc
  aussi d'un graphe reçu, et ce plan peut nommer le fichier du débruiteur. Le moteur natif cherchait ce
  fichier sans borner le nom. Désormais (`electron/acestep-plan.cjs`, `refusDuDebruiteur`) :
  - **le nom est un fichier `.gguf` seul**, sans dossier, cherché comme avant dans les dossiers des
    modèles d'ACE-Step. Tout autre nom est refusé avant que le disque soit consulté, et le message dit
    pourquoi, dans la langue de l'interface ;
  - **rien ne change pour un plan du planificateur**, qui ne nomme pas de débruiteur, ni pour un
    réglage « Modèle », qui choisit toujours parmi les trois.
  - **Gardes** :
    - `electron/acestep-debruiteur-du-plan.test.ts` : la règle, puis le canal du rendu appelé comme la
      page le ferait, avec un témoin ;
    - `tests-e2e/modeles-dans-leurs-dossiers.spec.ts`, dans l'application construite et dans
      `npm run test:electron` : un graphe dont le plan nomme un dossier est refusé. Témoin : un plan qui
      nomme un fichier seul va, comme avant, jusqu'au contrôle du disque.
