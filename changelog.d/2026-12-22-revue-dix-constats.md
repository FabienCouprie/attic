### Security

- **RETOUCHER UN SCRIPT REÇU NE L'AUTORISE PLUS EN ENTIER.** Revue du 2026-12-22. L'éditeur de « Python » et de
  « Julia » déclarait « écrit ici » tout texte qui différait du réglage en place : un script arrivé dans un projet reçu,
  dont on corrigeait un caractère, s'exécutait ensuite sans la boîte d'autorisation.
  - **Ce qui change.** `scripts:ecrit-ici` reçoit le script et le texte qu'il remplace, et `inscrireEcritIci`
    (`electron/scripts-autorises.cjs`) n'inscrit que si ce texte d'avant était vide ou déjà autorisé ; un texte d'avant
    absent refuse. Les scripts que l'application pose elle-même sur le nœud comptent pour un texte vide.
  - **Ce qui ne change pas.** Retoucher un script déjà lu, ou écrit ici, ne demande toujours rien. La retouche d'un
    script reçu laisse la boîte se poser une fois, au Lancer suivant, sur le texte entier.
  - **Gardes** : `electron/scripts-autorises.test.ts` et `src/vues-domaine/vues-code.test.ts`, seize cas rouges sur le
    code d'avant ; l'étape « 3 bis » de `tests-e2e/consentements-dans-application.spec.ts`, verte dans Electron sur
    l'application construite, et rouge sur le processus principal d'avant (« une retouche a autorisé un script reçu »).
  - **Vérifié, pour les dix corrections de cette revue** : `tsc -b` à 0 ; `oxlint` à 0, 31 avertissements dont aucun
    dans un fichier touché ; passe complète de vitest en 543 s, 1 313 fichiers. Depuis un arbre sans `node_modules`,
    1 276 sont verts et 27 ne se chargent pas ; 19 de ceux-ci sont verts relancés depuis le dépôt principal, et les 8
    qui restent lisent le `node_modules` ou les modèles de l'arbre, absents. 59 cas de vitest, neufs ou retouchés, vus
    rouges sur le code d'avant, une correction défaite à la fois.

- **UN NOM DE FLUX NTFS NE CONTOURNE PLUS LA LISTE DE REFUS À L'ÉCRITURE.** Revue du 2026-12-22. `piege.bat::$DATA` avait
  pour extension lue `.bat::$data`, absente de la liste, alors que NTFS écrit `piege.bat`. Mesuré sous Node 26, sur deux
  volumes NTFS : `copyFile` et `writeFile` vers `a.bat::$DATA` créent `a.bat`, dix-neuf octets ; `d.txt:flux` écrit un
  flux caché ; seul un renommage vers un tel nom lève.
  - **Ce qui change.** Sous Windows, `ecritureAutorisee` (`electron/chemin-sur.cjs`) refuse tout segment de chemin qui
    porte « : » sans être une lettre de lecteur. La liste de refus reçoit `.dll`, `.ocx`, `.cpl`, `.msc`, `.chm`, `.inf`,
    `.scf`, `.library-ms`, `.searchconnector-ms`, `.settingcontent-ms`, `.appref-ms`, `.application` et `.desktop`.
  - **Sous Linux et macOS**, « : » reste un caractère de nom de fichier (« prise 12:30.wav ») et n'est pas refusé ;
    `.desktop`, le lanceur de Linux, l'est partout.
  - **Garde** : `electron/chemin-sur.test.ts`, les deux plateformes nommées ; trois cas rouges sur le code d'avant.

- **COLLER UN TEXTE NE POSE PLUS QUE LES SAISIES QU'UN PROJET CONSERVE.** Revue du 2026-12-22. Un texte au format
  `attic/noeuds`, copié depuis n'importe où, posait sur le nœud tous les champs de `data` qu'il portait : une autre fiche
  que celle que le tri avait jugée, des réglages qui n'étaient pas un objet, des champs de résultat montrés sans Lancer.
  - **Ce qui change.** `lireCopie` (`src/ui/presse-papiers-noeuds.ts`) ne garde de `data` que les champs de
    `CHAMPS_ENREGISTRES`, et la fiche et les réglages du nœud collé sont ceux que le tri a lus, posés en dernier.
  - **Garde** : `src/ui/presse-papiers-noeuds.test.ts`, sept cas rouges sur le code d'avant ; un autre tient qu'une
    copie faite ici n'y perd aucune saisie.
  - **Non vérifié** dans l'application : le collage lui-même, au clavier.

- **LE TYPE D'UNE POCHETTE DE MP3 SE LIT DANS SES OCTETS, ET LA GALERIE L'ÉCHAPPE.** Revue du 2026-12-22. Le type
  déclaré par la trame APIC d'un MP3 entrait tel quel dans l'attribut `src` de la page que « Galerie d'exposition »
  écrit : un type fabriqué y fermait l'attribut et posait un gestionnaire, exécuté chez quiconque ouvrait la galerie.
  - **Ce qui change.** `mp3:extraire-pochette` ne lit plus le type déclaré : `electron/type-d-image.cjs` reconnaît
    JPEG, PNG, GIF et WebP à leur signature, et une image d'un autre format n'est pas rendue. La galerie échappe
    l'adresse de la pochette comme ses autres attributs.
  - **Gardes** : `electron/type-d-image.test.ts`, par le vrai canal sur un MP3 fabriqué, et
    `src/plugins/galerie-exposition.test.ts`, qui relit la page écrite par un analyseur HTML ; cinq cas rouges sur le
    code d'avant, dont la page qui portait `<img onerror>`.
  - **Non vérifié** dans l'application : une galerie écrite depuis un vrai dossier de MP3.

- **LA FEUILLE DE STYLE D'UN DESSIN NE VAUT PLUS QUE POUR LUI.** Revue du 2026-12-22. La feuille `<style>` d'un dessin
  SVG reçu s'appliquait à toute la page : elle pouvait masquer ou déguiser l'atelier tant que le projet restait ouvert.
  - **Ce qui change.** `ui/dessin-sur.ts` ne garde une feuille que si chacun de ses sélecteurs commence par
    l'identifiant d'une balise du dessin qui la contient, suivi d'un descendant, et si la page ne porte pas déjà cet
    identifiant hors d'un dessin. Une feuille qui porte une chaîne, un commentaire, une parenthèse dans un sélecteur ou
    une règle imbriquée est écartée entière, et la console le dit.
  - **Ce qui ne change pas.** Les partitions de Verovio, qui préfixent déjà leurs règles, passent intactes :
    `src/docs/puits-html.test.ts` le tient sur les graveurs du dépôt.
  - **Ce que cela ne fait pas.** Un dessin règle toujours ses propres formes, leur place comprise, par ses attributs
    comme par sa feuille.
  - **Garde** : `src/ui/dessin-sur.test.ts`, où le navigateur de jsdom juge si l'atelier témoin est atteint ; quatre
    cas rouges sur le code d'avant.
  - **Non vérifié** dans l'application : une partition gravée à l'écran.

### Fixed

- **HORS DE WINDOWS, « ARRÊTER » EMPORTE L'ARBRE D'UN TRAVAIL.** Revue du 2026-12-22. Sous Linux et macOS, « Arrêter »,
  le délai d'un script et la sortie de l'application ne tuaient que le processus direct : ce qu'un script Python avait
  lancé continuait de tourner.
  - **Ce qui change.** `tuerArbre` (`electron/travaux.cjs`) lit la table des processus par
    `ps -A -o pid= -o ppid=`, arrête l'enfant, puis chacun de ses descendants par SIGTERM. Sans `ps`, il arrête
    l'enfant seul, comme avant. Sous Windows, rien ne change.
  - **Relevé** dans Ubuntu (WSL 2, procps-ng 4.0.4) : une ligne par processus, deux nombres, pas d'en-tête ; la table
    relevée est celle du cas.
  - **Non vérifié** : la mise à mort elle-même sous Linux ou macOS, faute d'un Node sous Linux sur ce poste. Seule la
    lecture de la table est éprouvée, par `electron/travaux.test.ts`.

- **UN COMPOSANT RÉIMPORTÉ TOURNE SOUS SON CODE NEUF.** Revue du 2026-12-22. Le cadre d'un composant installé était
  gardé par identifiant et son code n'y était posé qu'une fois : après un réimport, l'ancienne version tournait jusqu'au
  redémarrage, et une version qui ne se posait pas faisait échouer sa correction avec la même erreur.
  - **Ce qui change.** `ui/bac-a-sable-noeud.ts` garde le code avec le cadre : un code différent ferme le cadre et en
    ouvre un neuf. Une exécution en vol dans le cadre fermé est rendue par un refus qui demande de relancer.
  - **Gardes** : `src/ui/bac-a-sable-noeud.test.ts`, cinq cas rouges sur le code d'avant ;
    `tests-e2e/bac-a-sable-noeud.spec.ts`, quatre cas verts dans Chromium sur l'application construite : la version 2
    répond dans un cadre neuf, un seul cadre reste ouvert, et le code corrigé se pose après une faute de syntaxe.
  - **Non vérifié** : le réimport d'un `.zip` par la boîte d'installation ; l'épreuve appelle le bac par sa couture.

- **HORS DE WINDOWS, LE CHEMIN PROPOSÉ À L'ENREGISTREMENT EST DANS LE DOSSIER DE TRAVAIL.** Revue du 2026-12-22. Le
  premier « Enregistrer » et l'export d'un paquet `.attic` joignaient le dossier et le nom par « \ » : sous Linux et
  macOS, le dialogue recevait « /home/moi/Attic\projet.json », un nom de fichier d'un seul tenant.
  - **Ce qui change.** `cheminDans` (`src/ui/dossier-du-projet.ts`) joint par le séparateur du dossier ; sous Windows,
    le chemin proposé est le même qu'avant.
  - **Gardes** : `src/ui/dossier-du-projet.test.ts`, `src/ui/ecriture-projet.test.ts` et
    `src/ui/paquet/plafond-du-paquet.test.ts`, trois cas rouges sur le code d'avant.
  - **Non vérifié** sous Linux ni macOS : le dialogue lui-même.

- **HORS DE WINDOWS, LES CONVERSIONS PAR DOSSIER ÉCRIVENT DANS LEUR DOSSIER DE SORTIE.** Revue du 2026-12-22.
  « Conversion WAV→MP3 », « MP3→WAV » et « MIDI→MP3 » joignaient le dossier de sortie et le nom par « \ » : sous Linux
  et macOS, chaque écriture visait un fichier à côté du dossier voulu, ou était refusée.
  - **Ce qui change.** Les trois joignent par `joindre` de `src/plugins/lotGlobal.ts`, comme le traitement par lot.
  - **Limite connue** : un dossier de sortie sans aucun séparateur, ou la racine « / », garde « \ ».
  - **Garde** : `src/plugins/collections-chemin-de-sortie.test.ts`, les trois conversions sur quatre dossiers, rouges
    toutes les trois sur le code d'avant.
  - **Non vérifié** sous Linux ni macOS : une conversion réelle.

- **UN SON DE PLUS DE DEUX CANAUX SE REPLIE AVANT D'ÊTRE ÉCRIT EN MP3.** Revue du 2026-12-22. Un MP3 n'écrivait que les
  deux premiers canaux, sans message : d'un 5.1, la voix du canal central disparaissait.
  - **Ce qui change.** `voiesPourMp3` (`src/audio/io.ts`) replie en stéréo d'après la disposition déclarée du son, puis
    ramène la crête à 0,99 si le repli la dépasse. Un son de plus de deux canaux sans disposition déclarée est refusé
    par un message, en français et en anglais, qui dit de le réduire ou de l'écrire en WAV.
  - **Ce qui ne change pas.** Un son mono ou stéréo s'écrit comme avant.
  - **Garde** : `src/audio/mp3-canaux.test.ts`, huit cas rouges sur le code d'avant, dont le fichier d'un 5.1 où seul
    le centre sonne : relu, il était muet.
  - **Non vérifié** dans l'application : le nœud « WAV → MP3 » sur un son multicanal.
