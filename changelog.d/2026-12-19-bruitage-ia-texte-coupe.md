### Fixed

- **« BRUITAGE IA » DIT QUAND LA DESCRIPTION EST TROP LONGUE.** Le modèle lit 256 jetons, soit environ deux
  cents mots anglais ou cent cinquante mots français. Le reste était ignoré sans un mot. Le message du nœud
  cite maintenant les derniers mots lus, comme celui de « Texte → image ».
  - **Les sons ne changent pas** : le modèle reçoit les mêmes jetons qu'avant, descriptions longues comprises.
