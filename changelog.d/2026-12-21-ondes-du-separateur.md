### Added

- **LE SÉPARATEUR IA MONTRE CE QUE CONTIENT CHACUNE DE SES SORTIES.** Demande de Fabien du 2026-12-21
  (« sur le composant Séparateur IA, mettre une waveform sommaire en face de chaque sortie sur le
  composant. Cela nous servira à savoir à l'avance si les sorties contiennent quelque chose
  d'intéressant »). Une petite forme d'onde paraît en face de chaque port de sortie à la fin de la
  séparation, sans rien brancher ni écouter ; le survol donne la crête en décibels.
  - **L'échelle est commune aux six sorties**, prise sur la plus forte crête du calcul, entrée comprise, et
    la hauteur suit la racine carrée du niveau. Une piste à −30 dB garde trois pixels sur seize, un résidu
    à −50 dB n'est plus qu'un trait. En échelle droite, la première disparaissait ; ramenées chacune à sa
    propre crête, toutes les pistes auraient paru pleines.
  - **Quatre états ne se confondent pas** : rien avant le calcul ; une onde ; un trait gris pour une sortie
    calculée et muette ; « non calculée » pour celle que le modèle choisi ne rend pas.
  - **Un ancien résultat ne passe pas pour le neuf.** L'aperçu part dès que le réglage change ou que le nœud
    repart, et un calcul arrêté en route n'en laisse aucun. Il paraît dès que la séparation finit, sans
    attendre la fin de la chaîne, puisqu'il sert à choisir quoi brancher.
  - **La couleur est celle du thème**, demandée par Fabien le même jour (« les formes d'ondes en bleu clair
    pour respecter le thème ») : le bleu clair du plan technique, le mauve du violet.
  - **Les poignées ne bougent pas** : mesurées au même endroit avec et sans les vues, sur un nœud de 240 et
    de 200 pixels. La taille du nœud ne change pas.
  - **Le calcul se fait une fois, à la fin de la séparation, et rend la main.** Mesuré dans la page
    d'Electron sur une entrée et six pistes stéréo de dix minutes : 0,7 s en tout, et la fenêtre jamais tenue plus de 0,1 s.
  - **Le registre des vues gagne une position « sortie »**, une vue par port, que tout composant peut
    employer (`ADDING-A-NODE.md`) ; `INTERFACE.md` dit lesquels en ont une. Seul le Séparateur IA s'en sert.
  - **Gardes** : vingt-quatre cas neufs en cinq fichiers, vus rouges avant le code, et quinze défauts plantés
    un à un, tous rouges. `tests-e2e/inference-onnx-dans-application.spec.ts` lit les six aperçus dans
    l'application construite et mesure les poignées ; rouge quand une vue agrandit la ligne du port.
  - **Vérifié** : les trois modèles, Demucs 6s, Demucs (HT) et MDX-Net, dans l'application construite, sur
    une chanson et sur une voix seule ; les deux thèmes, les deux langues, nœud replié, membre d'une bulle
    ouverte et d'une bulle dépliée après coup.
    `npx tsc -b` et `npx oxlint` à 0. Passe vitest complète en 18 min, 1 306 fichiers et 18 302 cas : huit
    rouges. Sept sont des dépassements de temps de rendus lourds (synthés, Griffin-Lim, Lucier, gammes de la
    boîte à groove), verts relancés seuls, 106 cas ; le huitième est la garde du binaire d'Electron, absent de
    l'arbre de travail. L'exécutable installé n'a pas été éprouvé.
  - **Dans un méta-composant ouvert, rien ne paraît**, comme pour tout ce qu'un nœud montre : ses membres y
    restent « En attente ».
