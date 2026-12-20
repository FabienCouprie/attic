### Fixed

- **CINQ DES SEPT ROUGES DU SECOND PASSAGE DE NUIT ONT LEUR REMÈDE (N14-A À N16-A).** La passe complète
  lancée sur #711 (run 49404192133, 2026-12-14) a rendu 326 verts, 26 sautés et 7 rouges. Seules trois
  specs changent ; le code de l'application n'est pas touché.
  - **Le mode hors ligne strict est de nouveau éprouvé sur le téléchargement (N14-A).** Depuis D13-A,
    le pont refuse huggingface.co au départ, avant d'en venir au mode hors ligne :
    `hors-ligne-dans-electron` lisait ce refus-là. Elle demande désormais un départ admis, sous
    `storage.googleapis.com/magentadata/`. Vue rouge avec le garde hors ligne retiré du
    téléchargement.
  - **Un exemple ouvert est le fichier courant, et la spec l'attend (N15-A).**
    `persistance-aller-retour` voulait qu'il ne soit « le fichier de personne », ce qui n'est plus
    vrai depuis le 2026-12-07, et passait par chance : mesuré, le chemin partagé s'écrit 250 à 500 ms
    après la lecture. Elle attend maintenant le chemin de la fenêtre et celui de l'en-cours partagé.
    Vue rouge avec un exemple ouvert sans chemin.
  - **`lecteur-apercu-perdu` se saute sur le runner de GitHub, et dit pourquoi (N16-A).** Le second
    Electron n'y efface pas les blobs de la première instance, même en 90 s, et le cas n'aurait rien
    à éprouver. Il reste joué partout ailleurs : 2 cas sur 2 verts sur ce poste.
  - **Deux rouges restent sans cause connue** : `paquet-attic-dans-application` (« Lancer » recalcule
    cinq nœuds) et `demonstration` (le calque du film encore là après 20 s), tous deux verts au premier
    passage.
