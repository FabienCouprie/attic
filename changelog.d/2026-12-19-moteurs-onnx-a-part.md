### Fixed

- **LA FENÊTRE NE SE FIGE PLUS PENDANT UN CALCUL DES SIX MOTEURS ONNX.** Demande de Fabien du 2026-12-19,
  après des lignes « Le processus principal a été occupé » au journal. Stable Audio 3, SDXS, Demucs, Audiobox
  Aesthetics, text2midi et SkyTNT calculaient dans le processus de la fenêtre, et chaque étape bloquait les
  clics jusqu'à sa fin. Désormais :
  - **Chaque moteur calcule dans son processus** (`electron/moteurs-a-part.cjs`), ouvert à son premier
    calcul et gardé ensuite avec son modèle.
  - **« Arrêter » rend la main aussitôt**, l'ouverture d'un modèle comprise : moins de 0,12 s dans les huit
    essais. Le processus est terminé, sa mémoire est rendue, et le run suivant rouvre le modèle. Une
    composition MIDI garde le sien : ses pas sont courts, et le dernier finit.
  - **Deux fenêtres ne s'arrêtent pas l'une l'autre** : un calcul qui attendait son tour se fait dans un
    processus neuf, et une composition en cours dans l'autre fenêtre n'est jamais coupée. Une fenêtre fermée
    emporte ses calculs, même celui qui attendait le téléchargement de son modèle.
  - **Un moteur qui tombe ne touche pas Attic.** Le nœud dit quel moteur s'est arrêté, le journal nomme le
    moteur et le canal, et le run suivant repart. Fermer Attic pendant un calcul n'y laisse aucun processus.
  - **Mesuré dans Electron sur les dix-neuf mêmes calculs, avant et après** : le journal passe de 130 lignes
    « occupé » à aucune. Le plus long blocage passe de 17,6 s à 0,9 s, pendant le passage vers la page des
    508 Mo d'une séparation de quatre minutes en six pistes ; il ne dépasse pas 0,12 s ailleurs.
  - **Le prix** : les durées restent dans le bruit de la mesure, sauf une composition SkyTNT, de l'ordre d'une
    seconde plus longue sur cinq. L'application prend jusqu'à 2 Go de plus au plus fort d'un calcul.
  - **Les résultats sont les mêmes à l'octet** pour SDXS, Demucs, Audiobox Aesthetics, text2midi et SkyTNT, en
    développement et dans l'application construite. Pour Stable Audio 3, c'est ce qui entre dans son décodeur
    qui est identique : le décodeur tire un bruit que la graine ne fixe pas, et deux rendus de même graine y
    différaient déjà.
  - **Gardes** :
    - `electron/moteurs-hors-du-principal.test.ts` refuse qu'un module du principal mène à
      `onnxruntime-node` ;
    - `electron/moteurs-a-part.test.ts` tient la file, l'arrêt, la mort, la relance et les deux fenêtres ;
    - `src/plugins/arret-des-travaux.test.ts` exige maintenant un chemin vers l'arrêt des nœuds de ces six
      moteurs ;
    - `scripts/lancer-le-paquet.cjs` vérifie qu'un processus de calcul s'ouvre dans l'application construite.
