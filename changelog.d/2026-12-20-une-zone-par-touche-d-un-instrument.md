### Fixed

- **CHAQUE TOUCHE D'UN INSTRUMENT N'A PLUS QU'UNE ZONE.** Demande de Fabien du 2026-12-20 (« Corriger »).
  Les deux dernières zones d'une banque de « Fin d'instrument » se recouvraient : la dernière note rendue est
  ramenée à « Note haute », plus près de l'avant-dernière que les autres entre elles. Dans Attic, la première
  des deux zones jouait les touches communes, et le dernier rendu pouvait ne servir à aucune touche. Dans un
  fichier d'« Export SFZ », ces touches étaient dans deux régions, qu'un échantillonneur fait sonner ensemble.
  - **Mesuré** sur toutes les bornes de 21 à 108 et les douze largeurs : 35 469 des 39 436 réglages à
    plusieurs zones se recouvraient, jusqu'à treize touches ; aucun ne se recouvre plus. Les réglages
    d'origine n'étaient pas touchés.
  - **Ce qui change** : chaque touche va à la note rendue la plus proche, la plus grave à égale distance. De
    48 à 72 avec une largeur de 6, les touches 70 à 72 jouent désormais le rendu de la note 72, et non plus
    celui de la note 67 transposé. Une à six touches du haut changent selon les réglages ; une banque sans
    recouvrement ne change pas. Un SFZ déjà exporté reste tel qu'il est : l'exporter de nouveau le corrige.
  - **L'exemple « Un écho en boucle et un instrument rejoué »** a ces réglages : la troisième note de son
    aperçu a maintenant le timbre de sa propre hauteur, son deuxième harmonique passant de −6,2 à −10,6 dB
    sous le premier. Les deux autres sont identiques au bit près. Son empreinte est relevée ; elle l'est aussi
    de la durée, 1,05 s au lieu de 1,15 s, que le retrait des silences finaux du 2026-12-16 avait changée.
  - **Vérifié dans l'application** : le SFZ écrit par Electron, de 48 à 72 avec une largeur de 6, porte les
    régions 48 à 60, 61 à 69 et 70 à 72. Aucun échantillonneur extérieur n'a été lancé.
  - **Garde** : `src/plugins/instrument-une-zone-par-touche.test.ts`. Correction défaite, cinq de ses sept cas
    rougissent.
  - **Vérifié** : `npx tsc -b` et `npx oxlint` sans erreur ; passe complète en 635 s, 1 237 fichiers et
    17 400 cas.
