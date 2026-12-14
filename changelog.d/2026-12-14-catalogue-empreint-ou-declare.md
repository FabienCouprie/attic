### Added

- **CHAQUE COMPOSANT DU CATALOGUE EST DANS LA BASE D'EMPREINTES, OU DÉCLARÉ HORS DE PORTÉE AVEC SA RAISON.** Demande de Fabien du 2026-12-14 (« Oui, les trois »), sur la critique « 93 composants sur 550 ont une empreinte sonore ». La base couvrait 94 composants sur 554. Rien ne disait pourquoi les 460 autres n'y étaient pas, et un composant neuf pouvait rester hors de toute surveillance sans que rien ne tombe.
  - **Ce qui change.** `tests-e2e/empreintes-hors-de-portee.json` range les 460 sous l'une de huit raisons, chacune expliquée dans le fichier, avec le détail qu'elle exige :
    - `aEmpreindre`, 246 : mesurés reproductibles au banc, pas encore dans la base ;
    - `sortieNonEmpreintable`, 160 : ni son, ni courbe, ni spectrogramme ;
    - `bureau`, 18 : un appel au processus principal d'Electron ;
    - `rienDeMesurable`, 14 : ils attendent ce que seul un composant précis en amont, ou une passe du moteur, fournirait ;
    - `saisie`, 12 : un fichier déposé, un enregistrement, une performance jouée ;
    - `reseau`, 5 : un modèle que le navigateur télécharge de huggingface.co ;
    - `nonReproductible`, 4 ;
    - `modele`, 1.
  - **Le garde.** `src/docs/couverture-empreintes.test.ts` gagne six cas, qui exigent ceci :
    - la base et la liste `SURVEILLES` du spec sont les mêmes ;
    - chaque identifiant du catalogue est dans la base ou déclaré, jamais les deux, et rien n'est déclaré hors du catalogue ;
    - les raisons sont exactement celles de la liste fermée ; chacune est expliquée et porte le détail qu'elle exige ;
    - ce qu'une raison affirme du registre y est vrai : un composant `sortieNonEmpreintable` n'a aucune sortie empreintable, un `aEmpreindre` en a une ;
    - la dette `aEmpreindre` ne dépasse pas son plafond, 246, et l'égale : elle ne fait que descendre ;
    - le nombre de composants et de workers que la CI annonce est celui de la base (voir « Fixed »).
  - **Le classement est mesuré, pas deviné.** Chacun des 300 composants hors de la base qui ont une sortie empreintable est passé deux fois au banc de `tests-e2e/banc-mesure.ts`, par une sonde non versionnée, la page rechargée à chaque mesure et la graine épinglée à 1.
    - Le réseau était coupé hors du serveur de la page, par un mandataire mort donné à Chromium. Ollama, qui écoute sur `localhost:11434` sur cette machine et pas sur la CI, était coupé lui aussi ; la sonde le vérifiait en démarrant.
    - Premier passage : 218 reproductibles. Les 82 autres ont été relus un à un, puis remesurés quand le banc pouvait mieux les nourrir : une sortie branchée, deux entrées, un réglage imposé, ou les modèles que `npm ci` pose sur la CI (GTCRN, Vosk, Magenta, Piper, Sherpa), liés depuis `E:\attic\public`.
  - **Ce que le relevé a appris.**
    - **24 composants à séquence ne rendent rien au banc**, sans être en faute : `plugins/sortie-audio.ts` ne calcule leur sortie « Audio » que si un câble en part, et le banc ne pose pas `sortieBranchee`. La sortie branchée le temps du relevé, les 24 rendent une empreinte reproductible.
    - **Resonance Audio n'est pas reproductible** : l'impulsion de sa réverbération tardive est un bruit tiré par `Math.random` (`node_modules/resonance-audio/src/late-reflections.js:164`).
    - **« Résultante de Schillinger » non plus** : elle appelle `rendreBatterieMidi` sans graine, et elle n'a pas de réglage « Graine ».
    - **« Rythme de Cantor » et « Metal synth » varient de très peu.** Le premier, graine 1, a la crête 0.899122119, ou 0.899122179 deux passages sur huit. Le second a le RMS 0.072048746, 747 ou 748, sur huit passages.
    - **Trois composants sont lents** : `continuation-spectrale-ar` (85 s), `continuation-spectrale-lstm` (76 s) et `harmoniser-coconet` (53 s).
  - **Vu rouge.** Dix fautes plantées tour à tour, les fichiers remis ensuite à l'identique (SHA-1 comparés). Chacune fait tomber le cas visé :
    - un identifiant retiré ;
    - un composant à sortie audio rangé en `sortieNonEmpreintable` ;
    - la dette poussée à 247, puis abaissée à 245 ;
    - une raison inconnue ;
    - un détail trop court ;
    - un composant hors du catalogue ;
    - un composant à la fois dans la base et déclaré ;
    - une ligne de base que le spec ne rejoue pas ;
    - la CI qui annonce de nouveau 72 composants.
  - **Vérifié dans l'ordre.**
    - `npx tsc -b` passe.
    - `npx oxlint` ne relève rien dans les fichiers touchés. Il les lit bien depuis cet arbre : une variable inutile plantée dans le garde, puis dans le spec, y a été relevée, puis retirée.
    - `npx playwright test tests-e2e/empreintes.spec.ts --list` lit le spec.
    - `npx vitest run`, seule sur la machine : 1 148 fichiers, dont 1 138 verts et 10 sautés ; 16 271 cas, dont 16 222 verts et 49 sautés, en 670 s.
    - `npm run changelog:essai` lit ce fragment.
  - **Ce qui reste.**
    - Faire entrer les 246 dans la base : c'est le lot 2.
    - Apprendre au banc à poser `sortieBranchee` : cela changerait la sortie audio, aujourd'hui nulle, des composants à séquence déjà dans la base, et chacun de ces changements devra être dit.
    - Remesurer sur la CI « DDSP Tone Transfer », dont SPICE manquait à la machine du relevé alors que le `postinstall` l'y pose.

### Fixed

- **LA CI ANNONÇAIT 72 COMPOSANTS ET 38 WORKERS SOUS SURVEILLANCE ; LA BASE EN TIENT 94 ET 43.** Le commentaire de l'étape « Empreintes sonores » de `.github/workflows/ci.yml` dit désormais 94 et 43, et le dernier cas du garde ci-dessus relit ces deux nombres.

- **LES EMPREINTES NE DÉPENDENT PLUS DE LA BANQUE SOUNDFONT POSÉE DANS `public/sf2/`, NI DU TEMPS QU'ELLE MET À SE CHARGER.** La base a été écrite sans la banque, et la passe de nuit la pose. Un générateur en synthèse « Automatique » la prend si elle est déjà chargée : `accord-mets.ts` lit `sf2Chargee()` à l'exécution, sans attendre le chargement que le démarrage de la page a lancé.
  - **Ce qui se passait.** Mesuré le 2026-12-14, `public/sf2/FluidR3_GM.sf2` posé. Sur cette machine, « Accord mets-musique » s'écarte de la base, sa crête passant de 0.235495374 à 0.474666268 ; c'est le seul écart sur les 94. Sur la CI, la passe de nuit éprouvée (run 49365826186) a passé ce spec, la banque posée elle aussi. Le même spec, la même banque, deux résultats : la lecture du code les explique par la vitesse du chargement, que le relevé n'a pas mesurée sur la CI.
  - **La correction.** `tests-e2e/empreintes.spec.ts` bloque `*/sf2/*` par le protocole de Chromium (`Network.setBlockedURLs`), et la requête échoue comme un fichier absent. Avec la banque posée, les 94 passent, en 3,4 min. Une route `page.route` aurait fait passer chaque requête par Node et coupé le cache HTTP. Mesuré sur la sonde de classement, qui recharge la page à chaque mesure, elle portait chaque composant de 6 à 8 s à quelque 50 s.
