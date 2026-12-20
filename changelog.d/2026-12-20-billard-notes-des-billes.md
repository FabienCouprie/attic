### Fixed

- **« BILLARD SONORE » : UNE BILLE NE SONNE PLUS QU'UNE NOTE À LA FOIS, ET DEUX BILLES AU MÊME DEMI-TON
  S'ENTENDENT TOUTES LES DEUX.** Demande de Fabien du 2026-12-20 (« l'ancienne note d'une bille sonne
  encore au choc suivant (558 chocs sur 1 761), et 60 fois deux notes se fondent en une »). Une note
  de 120 ms sonnait encore sous la nouvelle quand sa bille était frappée de nouveau avant la fin ; et
  quand deux billes de fréquences voisines se percutaient, 454 et 477 Hz par exemple, le rendu les
  prenait pour une seule note écrite deux fois et n'en jouait qu'une.
  - **Une bille ne fait sonner qu'une note à la fois** : sa note s'arrête au nouvel impact de la même
    bille, et s'éteint par l'enveloppe commune, sans saut. Choix de Fabien du 2026-12-20, l'arrêt plutôt
    qu'une note laissée finir sous la suivante.
  - **Chaque bille est une voix de la séquence, sur son propre canal MIDI**, le dixième, celui de la
    batterie, étant sauté. Le rendu ne fond ni ne raccourcit plus la note d'une bille à cause d'une
    autre. « Point d'écoute séquence » écrit désormais une piste par bille : à la graine 1, quatre pistes
    au lieu d'une, et plus aucune des 14 notes sur 30 que le pitch bend partagé déplaçait.
  - **Relevé sur trois cents graines**, à quatre billes et dix secondes, le réglage de l'empreinte :
    1 761 chocs entre billes et 9 107 impacts de bille. Avant : 262 impacts où la note précédente de
    la bille s'entendait encore sous la nouvelle, 60 chocs dont les deux notes se fondaient en une, et
    112 notes raccourcies par la note d'une autre bille tombée sur le même demi-ton. Après : zéro,
    zéro et zéro. La correction arrête 805 notes avant leurs 120 ms ; 555 l'étaient déjà au rendu, la
    note suivante tombant sur le même demi-ton, et 250 changent à l'oreille.
  - **Le 558 de la demande se retrouve exactement**, mais il comptait toute note plus ancienne encore
    sonore au choc, de n'importe quelle bille : 14 seulement venaient de l'une des deux billes du choc,
    545 d'autres billes frappées juste avant. Celles-là sont la polyphonie de la table, et la correction
    ne les touche pas : après elle, 567 chocs en entendent encore une, aucune n'étant plus fondue ni
    raccourcie.
  - **Empreinte** de la base complète, quatre billes, dix secondes, graine 1 : `0.061696033/0.548861742`
    devient `0.060698323/0.548861742`. Deux notes s'arrêtent plus tôt, 725 Hz sous 268 Hz à 4,418 s et
    359 Hz sous 302 Hz à 7,209 s ; la crête ne bouge pas. Aucun exemple livré n'emploie ce composant.
  - **Gardes** : `src/audio/billard-sonore.test.ts` et `src/plugins/billard-sonore.test.ts`, chacun vu
    rouge sous la faute plantée : 805 impacts où la note propre sonne encore sans l'arrêt ; 60 notes
    fondues, 101 raccourcies et un écart de 0,251 à l'oreille sans le canal ; 34 sauts sous l'enveloppe
    d'avant la PR #800.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur, aucun avertissement dans les fichiers
    touchés ; passe complète de Vitest, 1 263 fichiers et 17 767 cas verts, 49 sautés, en 584 s.
    Dans l'application servie par Vite, sous Chromium : `billard-sonore-dans-application.spec.ts` vert ;
    à la graine 21, au choc de 0,391 s, 454 Hz passe de 0,0043 à 0,1545 d'amplitude et 477 Hz de 0,1509
    à 0,1545 ; à la graine 2, l'ancienne fréquence après la coupe passe de 0,081 à 0,0000 (752,9 Hz) et
    de 0,089 à 0,0001 (453,2 Hz) ; le plus grand pas d'un échantillon au suivant vaut 0,486 fois celui
    que permettent les notes qui sonnent. Base complète des empreintes, bornée au composant, verte
    après réécriture.
