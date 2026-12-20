### Added

- **MIDIGENAI : TROIS COMPOSANTS POUR PROLONGER, ACCOMPAGNER ET RÉÉCRIRE UN MIDI.** Ils sont sous « Entrées › Gen AI
  midi (midigenai) », chacun avec une entrée et une sortie MIDI, et les réglages de tirage communs : température,
  top-k et graine.
  - « Continuer un MIDI (midigenai) » écrit la suite du morceau reçu, jusqu'à 2 048 jetons, et le garde entier. Le
    modèle lit un morceau trop long par ses dernières mesures, autant qu'il en tient.
  - « Accompagner un MIDI (midigenai) » joint au morceau entier une partie jouée avec ses premières mesures, de 1 à
    32, avec l'instrument choisi. Toutes ses pistes restent.
  - « Insérer dans un MIDI (midigenai) » réécrit de 1 à 4 mesures d'après ce qui les entoure. Hors du passage, les
    notes, les contrôles et les tempos du morceau ne changent pas.
  - **Les instruments du morceau gardent leurs canaux**, jusqu'à seize, et une partie neuve en prend un que le morceau
    ne joue pas.
  - **Le message dit ce que le modèle n'a pas lu :** depuis quelle mesure il lit un morceau trop long, combien de pistes
    il a retenues, et quelle mesure il ne connaît pas. Un fichier sans note, un fichier compté en images SMPTE, des
    mesures hors du morceau, un passage trop dense ou dans une mesure inconnue se refusent en clair.
  - **Le modèle** est midigenai v5 (MIT, Nicholas Bien ; 113 millions de paramètres), un paquet de 77,8 Mo qui se
    télécharge à la première exécution. Il calcule au processeur, dans un processus à part : la fenêtre reste libre, et
    « Arrêter » coupe le calcul.
  - **Mesuré dans Electron, sur quatre morceaux de 167 à 5 531 notes :** accompagner 4 mesures prend de 1,1 à 4,3 s,
    réécrire 2 mesures de 1,9 à 22,6 s. Prolonger de 128 jetons prend 3,1 s après 167 notes et environ une minute
    quand le morceau remplit la mémoire du modèle, soit environ 2 100 notes : la lecture fait presque tout ce temps.
    « Arrêter » répond en 0,2 s, pendant la lecture comme pendant l'écriture.
