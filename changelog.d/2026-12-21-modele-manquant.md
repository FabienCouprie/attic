### Fixed

- **UN NŒUD DONT LE MODÈLE MANQUE DIT PAR OÙ LE PRENDRE, AU LIEU DE PROMETTRE UN TÉLÉCHARGEMENT.** Relevé le 2026-12-21
  en relisant les documentations contre le code. La même note, « le modèle est récupéré d'abord : la première fois
  seulement », servait aux cinquante-quatre nœuds à modèle. Elle n'était vraie que de dix, dont le moteur prend le paquet.
  - **Trois notes au lieu d'une**, selon ce qui va se passer : le moteur prend le paquet (dix nœuds) ; le nœud le prend chez
    Hugging Face si le réseau répond (quatre nœuds de parole) ; ou il ne peut pas aboutir, et la note renvoie à l'icône
    « Récupérer les modèles IA ».
  - **Le message d'échec garde ce renvoi**, avec le poids du paquet : la note d'avancement disparaissait avec l'échec, qui ne
    disait souvent qu'un chemin de fichier. Rien ne s'ajoute quand le modèle est là, quand c'est une entrée qui manque, ni
    quand le message nomme déjà l'icône.
  - **Seul le paquet employé est annoncé** : « Séparateur IA » réclamait les trois siens, les quatre nœuds de Vosk les deux
    langues, « Classificateur de genre » et « Texte → image » le leur même remplacé par un modèle personnel.
  - **Gardes** : `src/plugins/message-modele-echec.test.ts` lance chaque nœud du manifeste sur un disque vide ;
    `electron/paquets-pris-par-les-moteurs.test.ts` relève les paquets que les canaux prennent, et les compare à la liste des
    dix ; quatre cas dans `src/core/contexte-de-passe.test.ts`.

- **SANS LEUR ARCHIVE, LES NŒUDS DE VOSK NE RESTENT PLUS « EN COURS » POUR TOUJOURS.** Trouvé par l'épreuve du défaut
  précédent, dans l'application construite : le `createModel` de `vosk-browser` n'écoute que « load », et son worker annonce
  une archive absente par « error ». Le nœud attendait sans fin, et la file avec lui ; la dictée vocale passe par le même
  chargement. Attic écoute désormais les deux, et la mort du worker, qu'elle arrête alors.
  - **Gardes** : trois cas dans `src/plugins/vosk-asr.test.ts`, et `tests-e2e/modele-absent-dans-electron.spec.ts`, qui lance
    trente-deux nœuds dans l'application construite, hors ligne et sans modèle. Avant la correction, le premier nœud de Vosk
    était encore en cours après 40 s et les autres en attente ; tous échouent maintenant en une dizaine de secondes, avec le renvoi à l'icône.

- **LE PAQUET DE KOKORO PRIS AU PANNEAU SERT DANS L'APPLICATION INSTALLÉE.** Le worker le cherchait à la racine, `/oonx/…`, ce
  qui ne désigne rien depuis `file://` : les 121 Mo étaient sur le disque, et « Kokoro TTS » comme la voix française
  repartaient chez Hugging Face, donc échouaient sans réseau. La page transmet maintenant l'adresse au worker, comme pour les
  autres modèles.
  - **Un paquet pris en cours de séance sert dès le lancement suivant du nœud.**
  - **Gardes** : quatre cas dans `src/workers/kokoro-local.test.ts`, et `tests-e2e/kokoro-dans-electron.spec.ts`, dans
    l'application construite et hors ligne : les deux cas rouges avant (« Failed to fetch »), les deux synthèses verts après.

- **DES COMMENTAIRES NE DISENT PLUS LIVRÉS DES MODÈLES QUE L'INSTALLEUR NE PORTE PLUS.** « Whisper », « Sherpa », SDXS et le
  module commun le disaient depuis le 2026-10-08. `src/docs/modeles-dans-l-installeur.test.ts` le refuse, d'après
  `build.extraResources`. Les fichiers de Magenta et de DDSP, qui le disent aussi, ont raison : `public/magenta` est dans
  l'installeur, et l'application installée le contient.
  - **Le septième poteau de la frontière est gardé** : `ui/options-machine.ts` entre dans la liste de
    `src/docs/frontiere-domaine.test.ts`, que le garde compare désormais au tableau de `PORTING-A-DOMAIN.md`.

- **Vérifications de ces quatre corrections.** `npx tsc -b` et `npx oxlint` à 0 ; quinze défauts plantés un à un, tous vus
  rouges ; passe vitest complète en deux moitiés parallèles, 18 195 cas, dix-sept tombés.
  - **Neuf tenaient à ce travail**, dans l'aide de banc `lancer-fiche.ts` et le compte des gardes d'`AGENTS.md` : corrigés.
  - **Six avaient dépassé leur délai ou leur seuil sous la charge**, et passent rejoués seuls ; deux demandent l'exécutable
    d'Electron, que l'arbre de travail n'avait pas.
  - **Rejoués après ces corrections** : les 145 fichiers de test qui passent par cette aide ou gardent le dépôt, 2 833 cas
    verts.
  - **Un échec resté sans cause.** `modele-absent-dans-electron.spec.ts` est tombée une fois. Seul son titre a été gardé : ni
    le nœud ni le délai ne sont connus. Cent dix-sept passages depuis, dont soixante sur une machine saturée, sont verts. Son
    message nomme les nœuds en attente, si cela revient.
  - **L'application installée n'a pas été éprouvée**, seulement l'application construite, sous Windows.
