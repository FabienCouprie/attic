### Added

- **CHANGER LE DOSSIER DES MODÈLES NE LES PERD PLUS : UN BOUTON « DÉPLACER » LES AMÈNE.** Décision de Fabien du
  2026-12-21 (« bouton déplacer »). Passer `dossierModeles` d'un dossier à un autre dans `config.json`, ou revenir
  au défaut, ne déplaçait rien et n'écrivait rien : Attic ne trouvait plus ses modèles et proposait de les
  télécharger une seconde fois.
  - **Attic retient le dossier qu'il sert**, dans `dossier-des-modeles.json`, à côté de `config.json`. Quand des
    modèles sont restés dans un dossier d'avant, l'icône « Récupérer les modèles IA » porte une flèche ; la tête de
    son panneau et le journal nomment l'ancien dossier, le nouveau et le poids.
  - **« Déplacer » les amène**, avec son avancement et un bouton pour l'interrompre. Sur un même disque, ce sont des
    renommages. D'un disque à l'autre, chaque fichier est copié, sa taille vérifiée, puis il s'efface de l'ancien ;
    sans la place qu'il faut, la copie est refusée avant de commencer.
  - **Rien ne se perd** : aucun fichier n'est écrasé, un dossier choisi garde ce qui n'est pas à Attic, et un
    déplacement interrompu laisse chaque modèle entier d'un côté ou de l'autre.
  - **Quand le nouveau dossier est sur un autre disque que le profil**, l'ancien sert encore, comme avant, et le même
    bouton fait la copie. Le nouveau sert dès qu'elle est entière, sans relancer.
  - **En développement**, le dossier de l'application installée n'est jamais proposé.
  - **Limite** : un changement fait avant le premier lancement de cette version ne se voit pas.
  - **Gardes** : `electron/dossier-des-modeles.test.ts`, dix-neuf cas sur de vrais dossiers ;
    `src/ui/etat-modeles.test.ts` et `src/ui/echecs-dits-a-leur-place.test.ts` pour le panneau ;
    `tests-e2e/dossier-modeles-dans-electron.spec.ts`, où le bouton est cliqué dans l'application construite, une
    fois sur un même disque et une fois de C: vers E:.

### Fixed

- **LA TRADUCTION DE L'ANGLAIS VERS LE PORTUGAIS MARCHE DE NOUVEAU.** Son modèle, `Xenova/opus-mt-en-pt`, n'est plus
  publié (Hugging Face répond 401). « Traduction OPUS-MT » et « Paroles multilingues (IA) » prennent
  `Xenova/opus-mt-en-ROMANCE`, sous le même choix : les graphes enregistrés n'ont rien à changer.
  - **Ce modèle connaît plusieurs langues, et le code de la langue voulue lui est donné par son numéro.** Écrit dans
    le texte, ce code est découpé comme un mot : relevé dans l'application construite, « The train to Lisbon leaves
    at half past eight. » devient « O comboio para Lisboa sai às oito e meia. » avec le numéro, et « Le train de
    Lisboa parte a 8:30. » sans lui.
  - **Relevé sur douze phrases** : onze justes, une avec un mot faux (« croissants » rendu par « centavos »).
  - **Le poids annoncé par le réglage « Paire » est corrigé** : de 315 à 510 Mo par paire, et non 30.
  - **Gardes** : `src/plugins/traduction.test.ts`, `src/workers/opus-code-de-langue.test.ts` et
    `src/plugins/textgen-ia.test.ts`.
- **LA TRADUCTION DE L'ANGLAIS VERS LE JAPONAIS MARCHE DE NOUVEAU.** `Xenova/opus-mt-en-ja` n'est plus publié non plus.
  Décision de Fabien du 2026-12-21 (« Essayer ce modèle ») : les deux mêmes composants prennent FuguMT, de staka,
  sous licence CC BY-SA 4.0, dans sa conversion `Kadonox/fugumt-en-ja-onnx` (316 Mo), sous le même choix.
  - **`Xenova/opus-mt-en-jap`, essayé d'abord, est écarté** : il ne connaît que la langue de la Bible, et rendait une
    phrase sur la colère pour la sortie d'un album.
  - **Relevé sur les douze mêmes phrases** : du japonais courant ; « Turn up the bass » devient une phrase sur un bus.
  - **Limite** : des paroles de 78 jetons sont rendues entières ; à 232 jetons, des lignes manquent. La notice le dit.
  - **Garde** : les mêmes fichiers.
