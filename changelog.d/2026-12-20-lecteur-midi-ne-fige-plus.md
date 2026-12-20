### Fixed

- **LE « LECTEUR MIDI » NE FIGE PLUS L'APPLICATION PENDANT SON RENDU.** Relevé par Fabien le 2026-12-20
  (« Il fige l'application au run »). Le rendu du fichier tenait le fil de la page d'un bout à l'autre :
  aucune image, aucun clic, « Arrêter » hors d'atteinte. Il rend maintenant la main toutes les quarante
  millisecondes, le nœud dit son avancement (« Rendu audio 17 % ») et « Arrêter » arrête aussi le calcul.
  - **Mesuré dans Electron**, plus long gel de la fenêtre avant et après, au SoundFont FluidR3 : 1,3 s puis
    0,14 s pour 167 notes ; 6,0 s puis 0,11 s pour 2 172 ; 6,3 s puis 0,10 s pour 711 notes longues ; 40,9 s
    puis 0,17 s pour 11 687 ; 60,7 s puis 0,10 s pour 5 531 notes sur neuf canaux. En FM, sur ce dernier
    fichier : 6,5 s puis 0,28 s, le reste étant la batterie. « Arrêter », demandé après 8 s de rendu, répond en
    0,15 s.
  - **Le son est identique au bit près** sur ces cinq fichiers au SoundFont et sur deux en FM.
  - **Ce que cela coûte** : le rendu entier dure de 7 à 22 % de plus, soit 72 s au lieu de 64 s pour le plus long.
  - **Douze autres composants en profitent**, qui rendent un fichier MIDI par le même chemin : « Sortie MIDI »,
    « Point d'écoute MIDI », « Capture MIDI », « Sélecteur multi-zones MIDI », « Texte → MIDI », « Gamme jouée »,
    « Accords joués », « ABC → MIDI », « Reprise ABC », « Conversion MIDI→MP3 », « Groove Box » et
    « Multi-réservoirs ».
  - **Ce qui reste** : au « Point d'écoute MIDI », la salle se calcule encore d'un seul tenant quand « Réverbe »
    est ouverte, 1,0 s pour un fichier de 2 min 17 (6,7 s avant, rendu compris). Les composants qui jouent une
    séquence au lieu d'un fichier, « Vitesse MIDI » par exemple, passent par un autre chemin et n'ont pas changé.
  - **Garde** : `src/plugins/rendu-cooperatif.test.ts`, dont onze des treize cas rougissent sans la correction,
    et `src/audio/souffle-de-rendu.test.ts`, qui compare le rendu coupé à celui d'un seul tenant.
  - **Vérifié** : `npx tsc -b` et `npx oxlint` sans erreur ; passe complète en 499 s, 1 259 fichiers et 17 680 cas
    verts. Un seul rouge, celui qui cherche l'exécutable d'Electron, absent de l'arbre de travail installé sans lui.
