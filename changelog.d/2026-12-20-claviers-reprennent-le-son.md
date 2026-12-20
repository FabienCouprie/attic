### Fixed

- **« CLAVIER MÉLODIE » ET « CLAVIER SFZ » SONNENT DE NOUVEAU APRÈS UNE PANNE DU SERVICE AUDIO.** Le service
  audio de Chromium peut mourir et renaître de lui-même ; un clavier déjà joué gardait son contexte suspendu.
  - **Mesuré dans Electron avant**, sur « Clavier mélodie » : service tué, plus une note ne sonnait, jusqu'à ce
    que la vue soit refaite. Après : la note suivante sonne.
  - « Clavier isomorphe » le faisait déjà ; les trois partagent maintenant le même code, et celui-ci ferme aussi
    son contexte en partant.
  - **Garde** : `src/vues-domaine/hooks/useContexteDeClavier.test.ts`.
