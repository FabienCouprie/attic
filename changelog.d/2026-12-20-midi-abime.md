### Fixed

- **UN FICHIER MIDI ABÎMÉ NE FIGE PLUS L'APPLICATION.** Une longueur abîmée faisait reculer la bibliothèque qui
  lit le MIDI : elle relisait les mêmes octets sans fin, et « Lancer » ne rendait plus la main.
  - **Mesuré** sur 600 fichiers portant huit octets abîmés : la lecture reculait dans 157, et ne finissait jamais
    dans 43 d'entre eux. Dans Electron, la page ne répondait plus et passait 4,3 Go en 19 s. Les 157 sont
    maintenant refusés en moins de 2 ms, et le nœud le dit. Toutes les lectures de MIDI passent par cette garde ;
    un fichier sain, ou coupé, se lit comme avant.
- **UN FICHIER QUI N'EST PAS DU MIDI DIT POURQUOI IL EST REFUSÉ.** Le nœud devenait rouge sans aucun message.
- **UN SON TROP LONG POUR UN TAMPON AUDIO SE DIT EN CLAIR**, au lieu d'un message anglais du navigateur. Une note
  qu'un fichier abîmé place à la douzième heure faisait échouer le rendu. Placée à la vingt-septième, elle
  donnait avec un SoundFont un son vide d'une seconde, sans erreur : ce rendu est refusé aussi.
