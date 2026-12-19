### Fixed

- **UN CÂBLE TIRÉ D'UN DÉBUT DE BOUCLE VERS LE DEHORS NE DISPARAÎT PLUS.** Un composant relié au début
  d'une boucle, sans mener à sa fin, ne recevait rien. Si son entrée était obligatoire, il se disait « non
  connecté » alors que le câble était là ; si elle était facultative, il se disait terminé, et la valeur
  manquait sans un mot.
  - **Il reçoit maintenant ce dont part le dernier tour**, décidé par Fabien. Un do monté d'un demi-ton par
    tour donne un ré au bout de trois tours ; un câble tiré de l'intérieur donne le ré dièse que ce tour rend.
  - **Pour les boucles de son, de MIDI, de séquences et « sur un plan »**, seules ou emboîtées. Le début
    annonce ces câbles avec les autres : « 1 sortie(s) prise(s) au dernier tour seulement ».
  - **L'ordre des câbles est gardé** : un mélangeur relié au début puis à la fin les joue dans cet ordre.
  - **Les notices des quatre débuts le disent**, dans les deux langues.
  - **Aucun graphe livré ne change** : les 35 exemples se déplient à l'identique avant et après.
  - **Gardes** : `src/core/boucle-cable-du-debut.test.ts`, `src/plugins/cable-du-debut-vers-le-dehors.test.ts`
    et `tests-e2e/boucles-imbriquees-dans-application.spec.ts`. Correction défaite, ils rougissent.
