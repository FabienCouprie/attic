### Fixed

- **DEUX RÉGLAGES CHANGÉS DANS LE MÊME GESTE TIENNENT TOUS LES DEUX.** Relevé par la seconde revue du 2026-12-24, demandée
  par Fabien (« refait une passe revue qualité »). Le second effaçait le premier : « Nouveau tour » du « Quiz » vidait les
  réponses et reposait les mêmes questions.
  - **Ce qui change.** Un réglage se calcule sur ceux que le nœud porte au moment de l'écrire, et non sur ceux du dernier
    rendu (`changerReglage`, `src/ui/hooks/useRelanceApresReglage.ts`).
  - **« Portée VexFlow » redimensionnée** ne changeait ni sa largeur ni sa hauteur : la taille du nœud s'écrivait une fois
    de plus, et reposait ses anciens réglages avec elle. Elle ne s'écrit plus qu'au fil du geste (`src/ui/AtelierNode.tsx`),
    et la séance rouverte la rend.

- **UN AUTRE FICHIER SFZ CHOISI SE FAIT ENTENDRE AU LANCER SUIVANT.** Même revue. « Banque SFZ » et « Clavier SFZ »
  écrivaient le fichier sur le nœud sans le dire au moteur, qui resservait la banque d'avant.
  - **Ce qui change.** Une vue qui choisit elle-même son fichier passe par un geste, `onPoserFichierLocal`
    (`src/ui/gestes-noeud.ts`), qui purge le cache du nœud et remet son aval en attente. « Explorateur musique » le prend
    aussi.

- **LE DERNIER FICHIER CHOISI L'EMPORTE, ET NON LE DERNIER LU.** Même revue. Deux pistes demandées coup sur coup se lisent
  en même temps, et la plus lente finissait par prendre la place de l'autre : « Lecteur musique » jouait alors une piste
  sous le nom d'une autre. De même dans « Explorateur musique », quand on parcourt la liste, et dans « Clavier SFZ ».

- **UN TEXTE MONTRÉ SUR UN NŒUD SUIT LE GRAPHE.** Même revue. « Entrée texte », « Modifier le texte » et le nom d'un fichier
  d'export gardaient l'ancien texte après un Ctrl+Z, un changement dans l'inspecteur ou l'ouverture d'un autre projet, et
  la frappe suivante l'écrivait par-dessus le nouveau.
  - **Ce qui change.** Ils prennent le champ des notes et des cadres (`src/ui/texte-en-cours.ts`) : le texte qu'on tape
    reste sous le curseur, et suit le graphe dès qu'on quitte le champ.

- **LA MOLETTE ZOOME LA FORME D'ONDE, ET NON PLUS LE CANEVAS.** Même revue. Sur « Sélecteur multi-zones », elle zoomait les
  deux, et l'onde partait sous le pointeur ; sur « Visualiseur », elle ne zoomait que le canevas, son écouteur étant posé
  sous les dessins de WaveSurfer.
  - **Rien ne dépend du système** pour ces cinq corrections, sinon les lectures de fichiers, qui passent par Electron.
  - **Gardes** : `src/ui/hooks/deux-reglages-d-un-geste.test.ts`, 4 cas, `src/vues-domaine/fichiers-choisis.test.ts`, 5 cas,
    `src/vues-domaine/textes-suivis.test.ts`, 7 cas, `src/vues-domaine/molette-des-ondes.test.ts`, 2 cas, un cas de plus dans
    `src/ui/hooks/fichier-local.test.ts`, et sept cas dans l'application,
    `tests-e2e/gestes-et-fichiers-dans-application.spec.ts`, tous rouges sur le code d'avant là où il avait tort. Douze
    fautes plantées une à une, chacune vue rouge.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète sous Linux, 1 338 fichiers, 18 713 cas passés et
    70 sautés ; quatorze cas tombent, et tombent aussi sur `master` dans le même conteneur. Les sept cas dans l'application
    passent dans Chromium, et tombent tous sur le code d'avant.
