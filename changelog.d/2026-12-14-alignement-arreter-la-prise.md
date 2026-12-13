### Fixed

- **SUR L'ÉCRAN DE CHUTE, « ARRÊTER LA PRISE » N'EST PLUS DÉCALÉ SOUS LA PHRASE QUI DIT LA PRISE.**
  - **Ce qui se passait.** Vu dans Electron 43 le 2026-12-14, sur un profil jetable, avec un faux micro et l'atelier tombé pendant une prise. La phrase « Une prise tourne encore sur « Enregistreur » : 11 s. Elle continue tant que vous ne l'arrêtez pas. » remplit la ligne de la carte. Le bouton passait donc à la ligne suivante en gardant sa marge de gauche, et restait décalé de 12 px sous le texte, dans les deux thèmes.
  - **La correction.** La ligne de chaque prise range la phrase et le bouton côte à côte, avec 12 px entre eux. Quand la phrase remplit la ligne, le bouton passe dessous, aligné sur le bord de la phrase. Un chemin sans coupure (« Prise arrêtée et écrite : … ») se coupe au lieu de déborder de la carte (`ui/frontieres.css`).
  - **Vérifié dans l'application**, sur le même montage :
    - le bouton commence au bord de la phrase, à 0 px, contre 12 px avant, en plan technique comme en violet, à la première chute comme à la seconde ;
    - avec une phrase courte, posée le temps d'une mesure, il reste sur la ligne, 12 px après le texte ;
    - le chemin de la prise arrêtée tient en deux lignes, sans rien qui déborde de la carte.
