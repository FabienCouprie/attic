### Fixed

- **« ARRÊTER » COUPE AUSSI OLLAMA, ET « DÉLAI MAX » EST TENU JUSQU'AU BOUT.** Les quatre nœuds qui font
  parler un modèle de langue, « LLM Ollama », « Édition ABC par LLM », « Prompt → graphe » et la mise en page
  de « Texte → image (MOSS) », passaient par une demande que rien n'arrêtait.
  - **Mesuré dans Electron avant**, contre un serveur qui tarde : après « Arrêter », une page rechargée ou une
    fenêtre fermée, la demande restait ouverte, et Ollama générait pour personne en tenant la carte graphique.
  - **Désormais la connexion se ferme dans les trois cas**, et c'est à cela qu'Ollama arrête son modèle.
  - **Un modèle long à charger n'est plus abandonné à cinq minutes.** « Délai max » réglé à trente minutes, la
    demande tombait à 306 s sous « UND_ERR_HEADERS_TIMEOUT ».
  - **Un serveur qui coupe sans répondre le dit en clair**, au lieu d'un code.
  - **Gardes** : `electron/ollama.test.ts`, `src/plugins/ollama-arret.test.ts`,
    `src/plugins/arret-des-travaux.test.ts`.
