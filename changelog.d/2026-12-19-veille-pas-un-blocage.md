### Fixed

- **UNE MISE EN VEILLE DE L'ORDINATEUR NE S'ÉCRIT PLUS COMME UN BLOCAGE D'ATTIC.** Au réveil, le journal
  des plantages disait le processus principal « occupé » pendant toute la veille : « au moins 65628 s »
  au journal de Fabien du 15 décembre, soit plus de dix-huit heures.
  - **Le journal dit la veille pour ce qu'elle est**, à titre d'information : « Attic n'a pas tourné
    depuis 02:30:52 : l'ordinateur était en veille, ou le programme suspendu. »
  - **Un vrai blocage reste signalé**, pour sa seule durée, même quand une veille le précède ou le coupe.
  - **Vérifié dans Electron** : le processus suspendu cinq fois, de 4 à 9 s, cinq lignes de veille et
    aucun blocage ; le processus tenu 6 s, le blocage écrit comme avant. La mise en veille de l'ordinateur
    lui-même n'a pas été éprouvée.
  - **Gardes** : `electron/principal-occupe.test.ts`, `electron/veilleur-principal.test.ts`.
