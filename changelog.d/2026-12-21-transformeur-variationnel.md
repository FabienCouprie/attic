### Added

- **UN TRANSFORMEUR VARIATIONNEL, TROISIÈME CHOIX DE « MODÈLE À BLANC » : UNE IDÉE TIRÉE AU SORT AVANT LA PREMIÈRE
  NOTE.** Demande de Fabien du 2026-12-21 (« ajoute et mesure un transformer variationnel comme tu le proposais avant »).
  - **Une idée est faite de seize nombres**, tirés d'une loi normale. Chacun penche tous les choix de la pièce d'un côté
    ou de l'autre. Un second petit réseau apprend à lire l'idée d'une pièce, et le modèle à récrire la pièce avec elle.
    Ce que la demande et la fiche disent déjà en est retranché : l'idée ne peut pas les contredire.
  - **« Apprentissage » trace une troisième courbe** : ce que l'idée d'une pièce apprend de ses notes, en bits. Le
    rapport prévient quand le modèle a appris à se passer d'elle.
  - **« Composer avec un modèle » gagne trois réglages et deux entrées.** « Graine de l'idée » garde ou change le
    caractère de la pièce ; « Force de l'idée » dit combien elle s'entend ; « Pièce A » et « Pièce B » reçoivent un MIDI
    dont le modèle lit l'idée, et « De A à B » va de l'une à l'autre. Le dessin montre les seize nombres.
  - **Mesuré sur l'exercice** (1 275 pièces, « Moyenne », six passes, RTX 2060) : 40 demandes tenues sur 40, contre 39
    pour le transformeur simple. Deux pièces d'une même idée ont 67 % de leurs hauteurs en commun et 36 % de leurs
    accords, contre 52 % et 19 % sous deux idées. Sans idée, ces parts ne bougent pas.
  - **Mesuré sur 1 174 vrais MIDI**, un quart d'heure : 2,411 de perte sur 400 extraits jamais lus, contre 2,389 pour le
    simple, soit le prix de l'idée et rien de plus. Au bout d'une heure, l'idée porte encore dix bits par pièce.
  - **Ce qui s'entend, sur le modèle d'une heure et « Fantaisie » à 0,6.** À force 3, la valeur par défaut, une même
    idée rapproche les pièces de 4,4 ± 1,2 points pour les instruments, 3,4 ± 0,8 pour les hauteurs et 5,1 ± 1,3 pour les
    durées (64 demandes) ; à force 6, de 11 à 13 points (32 demandes) ; à force 1, mesurée à 0,9, d'aucun.
    L'effet d'une pièce branchée sur « Pièce A » est léger : 4,6 ± 1,7 points pour les places et 5,5 ± 2,1 pour les
    durées (48 pièces).
  - **L'idée n'appuie que sur les signes plausibles**, ceux dont la chance vaut au moins un vingtième de celle du plus
    probable. À charge égale, elle s'entend mieux que grossie sur tous : 6,5 instruments par mesure à force 6, contre 6,2
    pour une idée grossie trois fois partout, qui ne rapprochait les pièces que de 1 à 7 points.
  - **Reste un défaut, commun aux trois transformeurs** : sur de vrais MIDI, ils jouent trop d'instruments à la fois. Sur
    48 pièces à « Fantaisie » 0,6 : 4,8 ± 1,0 par mesure pour le variationnel à force 3 et 6,8 ± 2,4 pour le simple de
    deux heures, contre 3,4 ± 0,5 dans les vraies pièces.
  - **Gardes** : `tests-e2e/apprentissage-moteur.spec.ts` compare la perte de la carte à celle du processeur et chaque
    gradient à la pente mesurée, idée comprise ; `audio/apprentissage/idee.test.ts` tient le tirage, l'échelle, ce qui
    est retranché et l'appui ; `plugins/modele-usage.test.ts` tient les réglages ; `tests-e2e/modele-midi-dans-application.spec.ts`
    joue la démarche dans Electron.
