### Fixed

- **Le journal nomme ce qui a bloqué Attic (D77-A).** Il disait qu'elle avait été occupée, et combien de
  temps, jamais par quoi. Une ligne suit maintenant chaque blocage :
  - « Cause du blocage : doc:ouvrir (5 s). », quand la fonction a tenu Attic d'une traite, ce qui se mesure ;
  - « Fonctions en cours pendant le blocage, dont l'une peut en être la cause : … », quand elle avait déjà
    attendu une fois ;
  - « Aucune fonction suivie n'était en cours… : sa cause reste inconnue. »
  - **Le nom s'écrit pendant que le blocage dure** : une Attic tuée à ce moment le laisse au journal.
  - **Ce qui est suivi** : chaque fonction que la fenêtre demande au processus principal, sous le nom de son
    canal, les deux protocoles d'Attic et l'écriture périodique du stockage.
  - **Vérifié** dans Electron : un appel natif de 5 s fait d'emblée, puis après une attente ; un blocage sans
    fonction ; Attic tuée pendant un blocage, puis relancée. Moins d'une microseconde par appel.
