### Fixed

- **UNE MISE À JOUR NE FAIT PLUS REVENIR UN GRAPHE D'AVANT.** Attic garde une copie de la séance quand une
  mise à jour a fini de se télécharger, et l'installe quand on quitte. La relance remettait cette copie
  sans regarder si l'on avait travaillé entre les deux.
  - **Ce qui se perdait, mesuré dans Electron** : sur une séance laissée par la 5.1.3, un graphe de trois
    nœuds fait après le téléchargement avait disparu à la relance. Celui d'avant s'affichait à sa place,
    sous le nom du fichier du suivant. Le fichier lui-même restait intact.
  - **Sans même installer** : la mise à jour téléchargée, une page rechargée revenait au graphe du
    téléchargement, et la copie n'était plus là pour l'installation.
  - **La copie ne sert plus qu'à une séance qui a tout perdu**, et attend l'installation. La langue et les
    méta-composants supprimés entre-temps ne reviennent plus en arrière non plus.
  - **Vérifié dans Electron**, sur les mêmes séances : le travail récent reste dans les trois cas, et une
    séance perdue est toujours rendue. L'installation d'une vraie mise à jour n'a pas été éprouvée.
  - **Gardes** : `src/ui/sauvegarde-avant-maj.test.ts`, `electron/ipc-maj.test.ts`.
- **« INSTALLER ET RELANCER » ATTEND QU'ATTIC SOIT FERMÉE.** L'installeur partait au clic, et il arrête de
  force une Attic encore ouverte.
  - **Ce qui se perdait, mesuré dans Electron** avec le contrôle de cet installeur : une prise au micro
    qu'aucun fichier ne gardait, la question « L'enregistrer d'abord ? » à l'écran, et Attic arrêtée neuf
    secondes après le clic, sans attendre la réponse.
  - **L'installeur part maintenant une fois les fenêtres fermées** : la question a eu sa réponse, les projets
    sont écrits. **Choisir de rester annule l'installation**, qui se fera à la prochaine sortie.
  - **Garde** : `electron/ipc-maj.test.ts`.
