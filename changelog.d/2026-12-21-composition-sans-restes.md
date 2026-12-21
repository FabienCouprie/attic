### Fixed

- **« COMPOSER AVEC UN MODÈLE » N'EMPILE PLUS DE NOTES QUE LE MODÈLE NE VOULAIT PAS.** Fabien, à l'écoute, a jugé les
  pièces décevantes. Une composition n'autorise que des signes jouables ; interdire un signe reporte ses chances sur
  ceux qui restent, et deux endroits en souffraient.
  - **Une nuance au milieu d'un accord.** Un accord s'écrit du grave à l'aigu. Après une nouvelle nuance, dans un accord
    chargé, le modèle croyait en ouvrir un autre et voulait une note plus basse ; seule une plus haute était permise, et
    l'accord grimpait jusqu'à la note 127. La nuance est maintenant reprise quand moins de la moitié des chances va à ce
    qui est permis après elle.
  - **La dernière mesure.** Une mesure de plus y est interdite, et ses chances allaient à d'autres instruments. Elles vont
    maintenant à la fin de la pièce.
  - **Mesuré** sur un modèle qui a appris 55 minutes de vrais MIDI, « Fantaisie » à 0,9, 24 pièces de 12 mesures aux mêmes
    demandes, avant puis après : 25 % puis 2 % de notes au-dessus de 96 ; 12 % puis 5 % des attaques avec six notes ou
    plus d'un même instrument ; 32 puis 3,3 instruments dans la dernière mesure, contre 4 dans les autres. « Fantaisie » à
    0,75, 48 pièces de six mesures : 9,3 ± 3,4 puis 2,9 ± 0,6 instruments par mesure, contre 3,4 ± 0,5 dans les vraies.
  - **Il en reste** : ces 5 % d'attaques à six notes ou plus sont 0,3 % dans les vraies pièces.
  - **Une même graine peut désormais rendre une autre pièce**, avec les trois transformeurs.
  - **Les notices conseillaient « Fantaisie » à 0,6 sur de vrais MIDI**, d'après des comptes que ces deux défauts
    faussaient. Elles conseillent 0,75 : à 0,9, les notes frottent deux fois plus souvent ; à 0,6, 46 % des attaques sont
    des accords de trois notes ou plus, contre 29 % à 0,75 et 20 % dans les vraies pièces.
  - **Gardes** : `audio/apprentissage/composition.test.ts` donne à la composition un modèle dont les envies sont écrites,
    et tient l'accord, la nuance permise, l'oubli d'un signe lu et la dernière mesure.
