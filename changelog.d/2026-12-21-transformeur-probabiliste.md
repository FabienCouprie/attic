### Added

- **UN TRANSFORMEUR PROBABILISTE, AU CHOIX DANS « MODÈLE À BLANC » : LA FORCE ET LE PLACEMENT DE CHAQUE NOTE SONT DES
  LOIS NORMALES.** Demande de Fabien du 2026-12-21 (« en plus d'un transformer simple l'utilisateur peut choisir
  d'utiliser un transformer probabiliste », puis « au lieu de retourner une valeur unique, on retourne un distribution
  de probabilité, une loi normale »).
  - **« Transformeur »** vaut « Simple » ou « Probabiliste ». Le simple reste celui d'avant, au bit près : chaque note
    tombe sur la grille, à l'une de huit forces. Le probabiliste écrit les mêmes notes, et rend pour chacune une
    moyenne et un écart pour sa force, une moyenne et un écart pour son avance ou son retard. Il tire dedans, puis relit
    ce qu'il a tiré avant la note suivante.
  - **« Apprentissage » dit à combien près le jeu est prévu**, sous les courbes et dans le rapport, à côté de ce dont le
    corpus varie. Il prévient quand toutes les notes du corpus tombent sur la grille : il n'y a alors aucun placement à
    apprendre.
  - **« Composer avec un modèle » montre le jeu de la pièce**, un instrument à la fois : un point par note pour ce qui
    est joué, un trait pour la loi dont il est tiré. « Fantaisie » élargit ou resserre ces lois.
  - **« Corpus d'exercice » gagne « Jeu »** : « Sur la grille », comme avant, ou « À la main », qui tire la force et le
    placement de chaque note dans des lois connues. Sans vrais MIDI joués, un transformeur probabiliste n'aurait rien à
    apprendre.
  - **Les notices donnent des réglages conseillés**, demande de Fabien (« tu écriras tes conseils de bon paramétrage
    dans la notice du node pour un jeu correct »), tirés des mesures ci-dessous.
  - **Mesuré** sur une RTX 2060, 1 275 pièces d'exercice jouées à la main, dont la loi est connue, un modèle « Moyenne »
    et 40 demandes tirées de pièces jamais lues. « Fantaisie » à 1. Six passes (5 min) : 38 demandes tenues, des
    forces 22 % trop dispersées. Douze passes (9 min) : 40 demandes tenues, forces et placements dispersés comme ceux du
    corpus, à 2 % près. À six passes, « Petite » en tient 22, et « Grande » 39, pour presque trois fois plus de temps.
  - **Le jeu pèse quatre fois moins que les notes dans ce que le modèle corrige.** À poids égal, il étouffait les notes.
    Sur 1 174 vrais MIDI, quatorze minutes et 60 pièces jamais lues, la surprise des notes elles-mêmes passe de 7,49 à
    6,53 par note, contre 6,94 pour le transformeur simple.
  - **Sur de vrais MIDI, il faut des heures**, et la notice le dit. Deux heures sur 6 586 pièces : « Moyenne » (2 M de
    poids) descend à 1,46 de perte sur 400 extraits jamais lus, et descend encore ; un modèle de 11 M de poids n'en
    est qu'à 1,82 au bout d'une heure quarante. Aucune taille au-delà de « Grande » n'est donc ajoutée.
    La notice conseille aussi « Fantaisie » à 0,6 pour ces modèles : à 0,9, celui de deux heures joue 8,8 ± 2,5
    instruments par mesure sur 48 pièces, contre 3,4 ± 0,5 dans les vraies ; à 0,6, il en joue 6,8 ± 2,4, soit 0,71 fois
    autant pièce à pièce (de 0,52 à 0,98). Une pièce sur quatre en garde plus de huit : le conseil aide, sans suffire.
  - **Gardes** : `tests-e2e/apprentissage-moteur.spec.ts` compare la perte de la carte à celle du processeur et chaque
    gradient à la pente mesurée, pour les deux transformeurs ; `audio/apprentissage/jeu.test.ts` tient les lois, leur
    tirage et leur largeur ; `tests-e2e/modele-midi-dans-application.spec.ts` joue la démarche entière dans Electron.
