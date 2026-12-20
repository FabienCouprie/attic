### Fixed

- **UNE CHAÎNE D'INSTRUMENT GARDE L'ORDRE DE SES CÂBLES, ET CHAQUE « FIN D'INSTRUMENT » SES NOTES.** Un
  composant qui lit ses entrées dans l'ordre des câbles recevait toujours en dernier celui sorti d'une chaîne
  d'instrument. Placé dans la chaîne, il recevait en dernier ce qui vient du dehors. Décidé par Fabien :
  « Les deux défauts ».
  - **Deux « Fin d'instrument » sur une même chaîne**, une banque sèche et une traitée par exemple : la
    première était fausse sur toutes ses touches. Aux réglages d'origine, la touche 23 jouait 28, la 28 jouait
    33, et la 108 jouait 23, sous le message « 18 notes rendues · de 23 à 108 ». Chaque touche joue sa note.
  - **Avec des bornes différentes**, la touche la plus grave de la première jouait celle de la seconde : une
    banque de 48 à 72 et une autre de 73 à 98, et la touche 54 jouait 79. Chaque fin a maintenant ses propres
    copies de la chaîne ; une chaîne partagée est donc jouée une fois de plus par fin supplémentaire.
  - **« Réunir des voix » et « Mélangeur de séquences »** inversaient les numéros de voix, et prenaient le tempo
    de l'autre séquence.
  - **« Rendu d'objets »** nommait les objets à l'envers. **« Mélangeur »** rend le même son ; seule l'étiquette
    de disposition suit maintenant le premier câble.
  - **Un graphe enregistré qui porte ce câblage change en conséquence** : notes d'instrument, numéros de voix,
    tempo. Aucun graphe livré n'est concerné : dans les 35 exemples, chaque entrée lit la même chose dans le
    même ordre, avant et après.
  - **Gardes** : `src/audio/instrument-ordre-des-cables.test.ts` et
    `src/plugins/ordre-des-cables-d-un-instrument.test.ts`. Correction défaite, 13 de leurs 19 cas rougissent.
  - **Vérifié dans l'application**, sur les sons rendus : trois fins sur une même chaîne jouent chacune leurs
    notes, et la voix 0 est celle du premier câble, au dehors de la chaîne comme au dedans.
