### Added

- **UN COMPOSANT « MIDI À L'ENVERS » (`midi-envers`).** Demande de Fabien du 2026-12-19
  (« pourrait-on construire un node qui prend un midi et le retourne joué à l'envers ? », puis
  « Oui, construis-le »). Il retourne un fichier MIDI entier : ses pistes, ses instruments, sa
  batterie et ses tempos. Il est dans la palette sous « Ordre et inversions ».
  - **Une note se retourne, un réglage non.** Une note qui va de s à e va de T − e à T − s. Un tempo,
    une mesure, un volume, un panoramique, un pitch bend ou une pédale vaut à partir de son instant :
    c'est l'état qui se rejoue à l'envers, et chacun vaut sur le même passage qu'avant. Chaque note
    garde le programme de son attaque.
  - **La batterie se retourne par ses attaques.** La durée écrite d'une frappe du canal 10 n'est pas
    entendue : retournée par sa fin, une frappe tomberait à côté du temps, et 30 % des frappes
    simultanées se sépareraient (66 732 groupes sur 225 479, relevé sur 791 fichiers réels, dont
    neuf sur dix du Lakh MIDI Dataset).
  - **Le retournement se fait autour d'une barre de mesure**, celle qui ferme le morceau. Les barres
    restent des barres, et un silence à la fin du fichier passe au début ; le message donne alors
    l'instant de la première note.
  - **Retourner deux fois rend le morceau de départ** : mêmes notes, mêmes instants, mêmes tempos,
    mêmes réglages. Vrai pour 786 des 790 fichiers réels essayés, 2,9 millions de notes. Dans les
    quatre autres, une levée ou une signature posée au milieu d'une mesure est complétée, et le morceau
    revient décalé d'un silence.
  - **Ce qui est retiré** : les messages système exclusifs placés après la première note. Le message les
    compte.
  - **Ce que la sortie « Audio » ne rend pas** : un canal qui change d'instrument en cours de morceau y
    joue d'un seul, comme dans tous les rendus d'un MIDI par l'application (101 des 791 fichiers relevés).
    Le fichier MIDI rendu les garde tous.
  - **« Rétrograde et palindrome » ne change pas** : les graphes qui l'emploient gardent leur son.
  - **Éprouvé dans l'application**, SoundFont chargée, sur deux vrais morceaux de 8 et 9 canaux,
    batterie comprise, à 21 et 35 tempos : mêmes instruments, l'harmonie du retourné suit celle de
    l'original lu à rebours, et les frappes attaquent à l'instant attendu. Le son a été mesuré, pas
    écouté.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète en 555 s,
    1 194 fichiers et 16 764 cas verts, 49 ignorés ; vingt-neuf fautes plantées une à une dans le
    module et le composant, toutes vues rouges.
