### Fixed

- **UNE BOUCLE DE GRAPHE GARDE L'ORDRE DE SES CÂBLES.** Un composant qui lit ses entrées dans l'ordre des
  câbles recevait toujours en dernier celui tiré de l'intérieur d'une boucle. Placé dans la boucle, il
  recevait le début après les autres. Retirer les câbles et les reposer n'y changeait rien.
  - **L'ordre est maintenant celui où les câbles sont posés**, au dehors de la boucle comme au dedans, décidé
    par Fabien. Cela vaut aussi dans des boucles emboîtées.
  - **« Fin d'instrument » rendait des notes fausses** quand elle recevait à la fois l'intérieur d'une boucle et
    sa fin : les touches 46, 59, 72, 85, 98 et 100 jouaient 46, 72, 98, 46, 72 et 98, et le message annonçait
    « 6 notes rendues ». Chaque touche joue sa note.
  - **« Réunir des voix » et « Mélangeur de séquences »** inversaient les numéros de voix, et prenaient le tempo
    de l'autre séquence.
  - **« Rendu d'objets »** nommait les objets à l'envers. **« Mélangeur »** rend le même son ; seule l'étiquette
    de disposition suit maintenant le premier câble.
  - **Un graphe enregistré qui porte ce câblage change en conséquence** : numéros de voix, tempo, notes
    d'instrument. Aucun graphe livré n'est concerné : dans les 35 exemples, chaque entrée lit la même chose dans
    le même ordre, avant et après.
  - **Gardes** : `src/core/boucle-ordre-des-cables.test.ts`, `src/plugins/ordre-des-cables-d-une-boucle.test.ts`
    et `tests-e2e/boucles-imbriquees-dans-application.spec.ts`. Correction défaite, ils rougissent.
