# AGENTS.md — travailler sur Attic

Attic est un éditeur nodal pour la musique et le son : Electron, Vite, React 19, TypeScript,
600 composants. Le cœur (`src/core/`) ignore l'audio ; l'audio est un adaptateur branché dessus
(voir `PORTING-A-DOMAIN.md`). L'interface et les notices sont bilingues français / anglais.

**La règle qui gouverne toutes les autres : ici, une affirmation se mesure.** Un chiffre annoncé
sans avoir été relevé est traité comme une faute, pas comme une approximation. Le dépôt porte pour
cela un banc de mesure, une base d'empreintes et quarante-neuf gardes sur lui-même : ils
s'emploient, ils ne se réinventent pas.

---

## 1. L'ordre de vérification, avant d'annoncer quoi que ce soit

Dans cet ordre, et les cinq étapes :

```bash
npx tsc -b
```

Pendant le travail, `npm run types` vérifie les mêmes projets plus vite, en gardant un état d'une
passe à l'autre. Il ne remplace pas cette étape. Aucun `tsconfig` n'active `incremental` : `tsc -b`
sortirait à 0 sur une erreur née d'un autre projet (`scripts/types.mjs` dit la mesure).

```bash
npx oxlint
```

```bash
npx vitest run
```

4. **Vérifier dans l'application.** Un test vert ne dit pas qu'un composant fait ce qu'il annonce.
   Lancer le serveur de développement (`npm run dev`), puis mesurer le composant par le banc
   (section 5) ou exercer le chemin réel. Un comportement non vérifié à l'écran se dit « non
   vérifié », jamais « corrigé ».
5. **Écrire l'entrée dans un fragment neuf**, `changelog.d/AAAA-MM-JJ-<sujet>.md`, avec les
   chiffres relevés, et jamais dans `CHANGELOG.md`, que seul le versement touche, sur l'ordre de
   Fabien (contrat `scripts/contrat-changelog.mjs`, section 3). La forme est dans
   `changelog.d/README.md`, et `npm run changelog:essai` la vérifie.

Ce qui reste bloqué, écarté ou non fait se dit explicitement, avec sa raison. Livrer la moitié d'un
travail en laissant croire qu'il est entier est le défaut que tout l'appareil de ce dépôt existe
pour empêcher.

## 2. Commits et publication

- **Aucun commit sans ordre explicite.** Travailler, vérifier, rendre compte ; attendre la demande.
- **Aucune publication sans accord séparé** : pousser et ouvrir une pull request sont deux
  décisions distinctes de celle de committer.
- **Une pull request n'est dite prête qu'avec ses contrôles distants verts.** Après une poussée ou
  l'ouverture d'une PR, lire `gh pr checks <n>` et attendre ; un rouge se corrige sur la branche, se
  pousse, puis les contrôles se relisent (contrat `scripts/contrat-controles.mjs`).
- **Messages de commit en français, sans accents**, dans la forme `type(portee): resume`. Corps en
  paragraphes courts et capitalisés, qui disent ce qui a été mesuré. Terminer par la ligne de
  co-signature que l'outil impose.
- **Un commit ne contient que ce qui a été demandé.** Un nettoyage repéré en passant se signale, il
  ne se glisse pas dans le diff.
- Les tables générées (`COMPONENTS.md`, `DEPENDANCES-AUDIO.md`, `INTERFACE.md`,
  `MODULABLES.md`, `COMPATIBILITE.json`, `src/plugins/ordre-du-catalogue.txt`,
  `tests-e2e/composants-vues.json`) et les deux bases d'empreintes ne peuvent être cohérentes
  qu'en un point de l'arbre : les régénérer avant de committer, et préférer un commit entier à
  plusieurs commits dont certains échoueraient à leurs propres gardes.

## 3. Les huit contrats

Ils sont vérifiés automatiquement sous Claude Code, par les hooks déclarés dans
`.claude/settings.json`. **Un autre harnais ne les déclenchera pas : ils s'appliquent quand même.**
Chacun est né d'une faute réelle, et le script porte l'histoire en tête de fichier.

### `scripts/contrat-heredoc.mjs` — comment une retouche s'écrit

Une retouche d'un ou deux fichiers se fait avec l'outil d'édition, **jamais par un script** :
l'édition compare les octets déjà lus, donc ni l'encodage ni les fins de ligne ne peuvent mordre.
Un script ne se justifie que pour un travail répétitif sur beaucoup de fichiers ; il s'écrit alors
dans un fichier, se lance avec `PYTHONUTF8=1`, et lit et écrit en `encoding='utf-8', newline=''`.

**Est refusé** : du code passé au shell en argument de `-c` ou `-e`, et les heredocs porteurs de
code. Un accent grave y est une substitution de commande, et des guillemets imbriqués s'échappent à
la main.

### `scripts/contrat-notice.mjs` — ce qu'une notice peut dire

Une notice est un mode d'emploi : ton neutre et professionnel, références scientifiques si besoin,
rien d'autre. Elle dit, dans cet ordre, ce que le composant **fait** (première phrase, indicatif
présent, sujet le composant), comment chaque réglage agit, puis ce que rend chaque sortie. Chaque
terme employé doit se retrouver à l'écran : nom de port, nom de paramètre, libellé d'option.

**Ponctuation** : le tiret cadratin et le demi-cadratin sont interdits ; point, virgule,
point-virgule ou deux points.

**Sont proscrits** : la figure de style ; le journal de conception (« ce qui manquait », « un
premier jet ») ; le relevé d'essai (« mesuré », « vérifié ») ; **la comparaison avec un autre
composant** et le nom de l'application ; la recette et l'adresse au lecteur (« branchez »,
« réglez », « idéal pour ») ; l'annonce de plan ; la défense (« ce n'est pas un bogue »).

Un paramètre ajouté, retiré ou renommé s'écrit dans la notice, **dans les deux langues**.

### `scripts/contrat-noeud.mjs` — ce qu'un exécuteur a le droit de faire

1. **Un exécuteur n'écrit rien sur le nœud.** Il rend ce qu'il a à dire par trois canaux déclarés
   dans le retour de `executer` (voir `src/core/types.ts`) : `affichage` pour ce que le run a
   produit, `designe` pour ce qu'il a désigné de ses entrées, `moteur` pour ce qu'il demande au
   moteur. Écrire dans `ctx.noeud.data` est la faute que ce contrat existe pour empêcher : un champ
   posé là n'a pas de classe, donc rien ne l'efface, et il décrit à l'écran une exécution qui n'a
   plus lieu. Une vue n'écrit pas davantage dans ces canaux.
2. **Tous les paramètres déclarés agissent au run.** Un réglage lu puis versé dans un champ que
   personne ne consomme ne compte pas. La vérification se fait réglage par réglage : changer la
   valeur doit changer le résultat. Un réglage légitimement inerte porte sa raison écrite à côté de
   lui.
3. **Un lecteur de composant ne s'ouvre pas à pleine puissance** : tout ce qui se fait entendre
   depuis un nœud passe par `NIVEAU_ECOUTE` de `src/ui/niveau-ecoute.ts`.
4. **Un composant n'écrit pas sur `data`.** Après un run, le `data` d'un nœud et de ses vues est une
   copie fusionnée avec le résultat, et ce qui s'y écrit se perd au rendu suivant sans un mot. Ce
   qu'un composant pose sur un nœud passe par un geste de `src/ui/gestes-noeud.ts`, qui appelle
   `setNodes`. Le script relève toute écriture dans un `.tsx` modifié, et
   `scripts/contrat-noeud.test.ts` tient tout `src/` à zéro.

### `scripts/contrat-graphe.mjs` — ce qu'un graphe livré a le droit d'être

Dans un éditeur de nœuds, **un nœud sans câble ne participe à rien**. Le script compte les câbles
dans les graphes de `exemples/`, `presets/`, `tests-e2e/` et de la racine : nœuds orphelins, arêtes
pendantes, identifiants en double. Ce qui demande le registre vit dans
`src/docs/contrat-graphe.test.ts`.

`presets/` n'est pas versionné : c'est là qu'on travaille, et un graphe en cours de câblage y est
incomplet par nature. `exemples/` est versionné et livré : ce qui s'y trouve est montré à quelqu'un
d'autre, et n'a pas le droit d'être à moitié fait.

### `scripts/contrat-poussee.mjs` — ce qu'une poussée laisse derrière elle

**Après chaque `git push`, vérifier que la branche de base a bien reçu les commits.** Une pull
request fusionnée pendant que la poussée tourne prend la branche à l'état où elle était : les
commits qui arrivent restent sur une branche dont la pull request est close, et **rien ne
l'annonce** — la poussée réussit, la branche distante est à jour, et c'est la ligne principale qui
ne les a pas.

Le signe à lire : parmi les commits que la base a et que la tête n'a pas, une fusion dont le
**second parent est un ancêtre de la tête**. Cette fusion a pris la branche en vol, et tout ce qui
suit le point pris est dehors.

```bash
git fetch origin && git rev-list --merges --parents HEAD..origin/master
```

**La sortie** : repartir d'une branche neuve sur la base à jour, y reporter les commits par
`git cherry-pick`, pousser cette branche et ouvrir une pull request pour elle. La même condition
couvre la règle voisine : **une branche neuve après chaque fusion**, un commit ajouté sur une
branche déjà fusionnée n'étant dans aucune pull request.

### `scripts/contrat-controles.mjs` — ce qu'une pull request doit vérifier avant d'être dite prête

**Après une poussée ou l'ouverture d'une pull request, lire les contrôles distants et attendre
qu'ils soient tous verts avant de la dire prête.** Les vérifications locales ne voient pas CodeQL :
le 2026-12-15, la PR #719 a été poussée avec `tsc`, `oxlint` et les tests ciblés verts, mais CodeQL
rouge (`Incomplete multi-character sanitization` sur un `.replace(/<[^>]+>/g, "")` de
`audio/metadonnees-fichier.ts`). Le rouge n'est apparu qu'après la poussée.

Le contrat lit la pull request ouverte de la branche courante par `gh pr view --json` et son
`statusCheckRollup`. Un contrôle terminé avec `SUCCESS`, `NEUTRAL` ou `SKIPPED` est vert ; un
contrôle non terminé est en attente ; tout le reste est rouge, y compris une annulation ou un délai
dépassé. Sans aucun contrôle publié, la PR n'est pas prête. Branché en `Stop`, il rend la main avec
le code 2 tant qu'un contrôle n'est pas vert, et nomme ce qui bloque.

```bash
gh pr checks <numéro> --watch
```

**La sortie** : attendre ; si un contrôle est rouge, corriger sur la branche, pousser, puis relire
les contrôles jusqu'à ce que tous soient verts. **Ce qu'il ne voit pas** : un dépôt hors réseau ou
sans `gh` (il se tait pour ne pas casser la session), et une poussée qui ne concerne aucune pull
request ouverte. La règle vaut dans tous les cas, y compris pour un harnais qui n'exécute pas les
hooks.

### `scripts/contrat-arbre.mjs` — où une session a le droit de travailler

**Une session n'ouvre d'arbre git ni ne travaille hors de ses propres dossiers**, sauf exception
justifiée et déclarée. Ses dossiers sont le dossier des arbres de session du dépôt,
`.claude/worktrees/` sous le checkout principal, et son bac à sable, le dossier temporaire propre à
la session. Hors d'eux, l'application demande à Fabien d'approuver chaque écriture et chaque
commande, et **ce coût ne se voit pas du côté de la session**. Une pièce neuve se fait dans l'arbre
de la session, sur une branche neuve tirée de `origin/master` ; une épreuve jetable va dans le bac à
sable.

« Hors de `E:\attic` », quand un plan le demande, veut dire hors du checkout principal que plusieurs
sessions partagent, et non hors des dossiers de session : un arbre sous `.claude/worktrees/` est
l'un et l'autre. C'est la lecture contraire qui a fait naître ce contrat, le 2026-11-17.

**Est refusé** : `git worktree add` vers un chemin hors de ces deux dossiers, lu comme git le lirait,
après les `cd` et les `-C` de la ligne, en forme Git Bash `/e/…` comme en `E:\…` ; et tout chemin
que le script ne sait pas lire, une substitution ou une variable inconnue.

**L'exception** se dit d'abord à Fabien, puis se déclare sur la commande même, par un commentaire
que Bash et PowerShell ignorent tous deux :

```bash
git worktree add --detach <chemin> <commit>  # exception-arbre: <raison>
```

La seule connue : `npm ci` en EBUSY dans un arbre de session, l'application Claude tenant l'`asar`
de `node_modules/electron`. La vérification se fait alors dans un arbre détaché, ailleurs.

**Ce qu'il ne voit pas** : `git clone` vers un dossier étranger, `git worktree move`, et toute
écriture faite hors de la session par un autre chemin. La règle les couvre quand même.

### `scripts/contrat-changelog.mjs` — où s'écrit l'entrée d'un changement

**Une pull request n'écrit pas dans `CHANGELOG.md` : elle ajoute un fragment neuf**,
`changelog.d/AAAA-MM-JJ-<sujet>.md`. Chaque pull request écrivait en tête de la même section de
`## [Unreleased]`, et chaque fusion remettait toutes les autres en conflit : le 2026-12-12, #624,
#628, #630, #631, #632 et #635, à l'intégration continue verte, certaines deux fois. Deux fichiers
neufs n'entrent jamais en conflit.

Le fragment porte un ou plusieurs titres `### Added`, `### Changed`, `### Removed`, `### Fixed` ou
`### Security`, et sous chacun les entrées telles qu'elles seront dans le CHANGELOG, mot pour mot :
`- **TITRE.** texte`, les détails en sous-puces décalées de deux espaces. `changelog.d/README.md` en
donne la forme entière, et `scripts/verser-changelog.test.ts` fait rougir l'intégration continue
sur un fragment mal formé.

**`CHANGELOG.md` ne change que sur une branche `changelog/…`**, ouverte sur l'ordre de Fabien, dans
une pull request à part. Trois choses s'y font : le versement, par `npm run changelog:verser`, qui
range les fragments en tête de leur section, la date la plus récente d'abord, puis les retire ; la
publication d'une version ; la correction d'une entrée déjà versée. `npm run changelog:essai`
montre ce qui serait versé, sans rien écrire.

**Est refusé**, hors d'une branche `changelog/…`, dans un dépôt qui a un dossier `changelog.d/` :
une écriture dans le `CHANGELOG.md` de la racine par Edit, Write ou MultiEdit ; et un `git commit`
quand le `CHANGELOG.md` de l'index ou de l'arbre n'est ni celui de `HEAD`, ni celui
d'`origin/master`, ni celui de `MERGE_HEAD`. Une écriture par `sed` ou par un script est donc
arrêtée au commit, et la fusion de `master` qui apporte un versement passe. Une branche ouverte
avant ce contrat, dont `HEAD` porte déjà son entrée, passe tant qu'elle n'y touche plus ; à son
prochain conflit sur le CHANGELOG, elle reprend la version de `master` et déplace son entrée en
fragment.

**Pour repartir** : rendre au fichier la version de la branche, ou celle de `master` pendant une
fusion (`git checkout MERGE_HEAD -- CHANGELOG.md`), puis écrire l'entrée en fragment.

```bash
git restore --source=HEAD --staged --worktree -- CHANGELOG.md
```

**Ce qu'il ne voit pas** : un commit fait par `git merge`, `git rebase --continue` ou
`git cherry-pick`, un `git commit` lancé après un `cd`, et tout ce qui se fait hors de Claude Code.
La règle les couvre quand même.

## 4. La règle de sécurité pour l'oreille

**Une formule peut rendre 1000, et personne ne doit l'entendre.** Un composant qui calcule ses
échantillons par une expression mathématique ne connaît pas l'échelle de ce qu'il rend : `mag *
10000` est une formule comme une autre, et le casque de quelqu'un est au bout de la chaîne. La
règle a été fixée au début du projet et elle tient en quatre temps, dans cet ordre.

1. **L'échantillon est bridé à [-0,5 ; 0,5] avant toute autre chose.** C'est
   `securiserAmplitude(buffer, 0.5)` de `src/audio/math-formules.ts`, que tout chemin évaluant une
   formule doit appeler. Que l'expression rende 1000 ou `mag * 10000`, la sortie reste dans la
   plage audio usuelle, à la moitié de la pleine échelle.
2. **Le réglage « Volume » du composant s'applique ensuite**, sur un signal déjà borné. C'est ce
   qui garantit que le niveau final reste sous contrôle quoi qu'on règle : le curseur multiplie
   0,5, il ne multiplie pas 1000.
3. **Le « Volume » de ces composants vaut 30 % par défaut.** Un composant à formule s'ouvre bas.
4. **Amplifier est un acte explicite** : qui veut plus fort pose un composant d'amplification
   après, ayant écouté d'abord. Le gain n'est jamais donné d'avance.

**ET CE QUI SE FAIT ENTENDRE EST MESURÉ À L'ÉCRAN, par mesure de précaution.** Tout nœud qui
montre un lecteur montre au-dessus de lui son indicateur d'intensité, en code couleur du vert au
rouge : vert sous 0,3 de crête, ambre à partir de 0,3, rouge à partir de 0,7 (`IndicateurNiveau`
de `src/ui/AtelierNode.tsx`). Et le lecteur s'ouvre à `NIVEAU_ECOUTE = 0,3`
(`src/ui/niveau-ecoute.ts`), ce que le contrat de composant exige de tout ce qui se fait entendre
depuis un nœud.

**CE QUE CETTE RÈGLE NE COUVRE PAS.** Elle borne ce qui sort d'une formule, et non le niveau des
générateurs qui n'en emploient aucune : ceux-là s'alignent par l'usage, entre 0,5 et 1,0 de crête,
et cet alignement n'est écrit nulle part. Un composant qui sort dix fois plus fort que ses voisins
se relève donc à l'oreille, et non par un garde.

## 5. Les gardes exécutables, et comment s'en servir

Ceux-là ne dépendent d'aucun harnais : `npx vitest run` les heurte tous.

- **`src/docs/*.test.ts`** — quarante-neuf contrats sur le dépôt lui-même : registre des réglages,
  **le contrat de chaque composant tel qu'un graphe enregistré en dépend**, graines,
  cœurs par trames, registre anglais, **texte en dur des vues — qu'aucun ne dépende de la langue** —,
  caractères de contrôle, style de documentation, classement
  théorique, contrat de graphe, générateur commun du hasard, **le bruit rose commun — que le filtre de
  Kellet ne s'écrive qu'une fois** —, frontière du domaine, **les identifiants
  de fiche — qu'aucune chaîne du cœur n'en nomme un, plus aucune dette depuis le 2026-11-21** —, frontière du cache
  du moteur, couverture des
  empreintes, le serveur des specs de bout en bout, le pilote d'un graphe entier, **les sélecteurs
  d'entrée de fichier — que chaque `[accept…]` d'une spec désigne une valeur que `src/` pose** —, **les profils
  jetables — qu'aucune épreuve ne lance Electron sur le profil de l'application installée** —, **le croisement
  des nomenclatures — sous chaque valeur d'une nomenclature, chaque autre réglage agit encore** —,
  **la fréquence de travail — qu'aucun composant ne génère à celle de la carte son** —, **le socle figé —
  qu'aucun composant reçu ne prenne la place d'un natif** —, **les clés de réglage des graphes
  livrés — une valeur enregistrée doit encore être lue** —, **les écritures refusées — qu'aucun
  appel à `ecrireFichier` ne jette son résultat, la sanction par racines étant armée** —, **les vues
  d'image — qu'aucun composant qui rend une image ne la cache à son nœud** —, **les puits HTML —
  qu'aucun fichier de `src/` ne verse un texte dans la page comme du HTML, un dessin SVG reçu passant
  par `ui/DessinSur.tsx`, qui le refait balise par balise** —, **les options lues —
  qu'aucun champ du type des options d'un module audio ne reste sans lecteur** —, **le fichier de
  configuration — qu'aucune de ses clés ne reste sans lecteur ni sans sa ligne dans `CONFIGURATION.md`** —,
  **les outils sans `any` implicite — qu'aucun fichier de `scripts/` hors de la dette, et donc aucun
  fichier neuf, ne laisse un paramètre sans type, et qu'aucun fichier en dette n'en prenne un de plus :
  chacun a son plafond d'erreurs, qui ne fait que baisser ; `electron/`, sorti de la dette, est tenu par
  `tsc -b` lui-même** —, **le type du pont — qu'aucun fichier de `src/` ne lise `window.api` sous un
  transtypage, `as any` ou copie à la main** —,
  **les indices du moteur — que chacun soit porté par une vraie fiche d'un exemple que jouent le journal
  de passe et la base du son, ou déclaré non éprouvé ou hors de portée avec sa raison** —, **les gammes
  tenues — chaque réglage de gamme du registre est éprouvé sur ce que son nœud rend, sous chaque
  gamme offerte, ou déclaré tenu ailleurs ou hors de portée avec sa raison ; chaque accord qu'un nœud
  bâtit sur un degré est celui de la gamme, un degré sur deux ; le relevé entier est sous
  `npm run controle-gammes`, et la passe profonde, les douze clés, les réglages croisés et le son
  comparé au MIDI, sous `npm run controle-gammes-profond`** —, le classement des écarts d'une famille comparée, et la fraîcheur des tables générées. **La norme de taille y est contraignante** :
  aucun fichier neuf ne dépasse quatre cents lignes de code, les dix encore en dette, de quinze au
  départ, ne grossissent plus, et celui qui redescend dans la norme sort de la dette. Elle ne peut que
  décroître, et la liste est dans `src/docs/generer-compte-lignes.test.ts`.
- **`tests-e2e/empreintes.json` + `empreintes.spec.ts`** — l'empreinte du son de 95 composants
  surveillés, valeur efficace et crête à neuf décimales, plus leur message. Toute modification qui
  altère une sortie fait échouer ce test. Pour l'étendre :

```bash
DEV_URL=http://localhost:5175 ECRIRE_EMPREINTES=1 npx playwright test tests-e2e/empreintes.spec.ts
```

  **Relire le diff avant de committer** : une empreinte qui change est soit un progrès voulu, soit
  exactement le défaut que ce fichier existe pour attraper.
- **`tests-e2e/empreintes-catalogue.json` + `empreintes-catalogue.spec.ts`** — la base complète :
  l'empreinte des composants que le banc mesure reproductibles hors de la base rapide, chacun avec
  ses conditions de mesure (graine épinglée à 1, entrées nourries, réglage imposé). Elle tourne sur
  chaque pull request, comme la base rapide, et dans la passe e2e hebdomadaire. Un composant s'y
  ajoute par son entrée, `"empreintes": null`, puis :

```bash
ECRIRE_EMPREINTES_CATALOGUE=1 npx playwright test tests-e2e/empreintes-catalogue.spec.ts
```

  Seules les entrées sans empreinte s'écrivent ; une empreinte écrite ne se réécrit que nommée par
  `REECRIRE=<id>`. Une passe ne s'arrête pas au premier échec, elle les rend tous.
- **`tests-e2e/empreintes-exemples.json` + `empreintes-exemples.spec.ts`** — l'empreinte du son que
  rend **chaque exemple livré**, chaîne entière, un relevé par aperçu audio. Là où la base
  précédente surveille des composants **isolés** nourris d'un son d'essai, celle-ci surveille ce
  qu'on **entend** en ouvrant un exemple et en pressant Lancer : un défaut né de la rencontre de
  deux composants n'est visible que d'ici. C'est ce qui manquait le jour où « Étaler sur le
  clavier » a rendu cent trente cents de faux avec tous les nœuds au vert. Chaque relevé porte aussi
  les morceaux du WAV, comparés à l'identique : c'est par eux que se voient les métadonnées d'un
  fichier livré, que le son ne dit pas.

```bash
npm run test:empreintes-exemples
EXEMPLE=un-son-projete-en-microtonal npm run test:empreintes-exemples
ECRIRE_EMPREINTES_EXEMPLES=1 npm run test:empreintes-exemples
```

  Il **mesure son propre bruit** avant de surveiller : l'établissement joue chaque exemple trois
  fois et déclare *variable* ce qui ne se reproduit pas. La comparaison tolère un pour cent sur la
  valeur efficace et cinq sur la crête — une crête est **un seul échantillon sur des millions**,
  donc la statistique la plus fragile du relevé. Les exemples qui attendent un fichier de
  l'utilisateur sont hors de portée, mécaniquement.
- **`tests-e2e/graphe-complexite-dans-application.spec.ts`** — l'épreuve de la conception du
  graphe, demandée par Fabien le 2026-11-16 et gardée par sa décision. `exemples/gestion_graphe_complexite.json`
  emboîte trois boucles par passes (créneau, voix, cercle), replie leurs composants dans une bulle
  elle-même dans une bulle, et finit sur un point d'écoute. Le spec le mène bulles ouvertes, bulles
  repliées, après « Grouper en outil », puis rouvert d'un fichier dans un navigateur neuf, et compare
  chaque fois **le son rendu à un attendu calculé à la main** dans `graphe-complexite-attendu.ts` :
  la durée à la trame, les hauteurs de vingt-trois segments, les silences, la crête et la valeur
  efficace. Les empreintes, elles, ne savent que dire si le son a changé ; celle-ci dit s'il est juste.

```bash
npm run test:graphe-complexite
```

  **Vu rouge** sur deux fautes plantées : une boucle par cercle qui ne réinjecte plus, un début de
  boucle par voix qui rend la polyphonie entière. **Ce qu'il tient pour vrai et qui reste une
  question** : un méta qui enferme son point d'écoute ne montre aucun lecteur sur le canevas, et ne
  s'entend qu'ouvert, l'écoute sélectionnée. C'est la règle écrite le 2026-09-20, et la ligne qui le
  dit dans le spec est commentée pour le jour où elle changerait.
- **`tests-e2e/lexique-dictee.spec.ts`** — le **seul** instrument qui puisse vérifier que le moteur
  vocal sait prononcer la grammaire qu'on lui donne. `plugins/lexique-vosk.ts` tient la liste des
  mots que chacun des deux modèles, français et anglais, n'a pas, et ces listes sont **incomplètes
  par construction** : elles se font en lançant la dictée et en relevant chaque ligne « Ignoring
  word missing in vocabulary ». Tout garde unitaire qui s'y fie l'est donc aussi. Ce spec lance la
  dictée pour de bon, dans l'interface française puis dans l'anglaise, avec un micro simulé, et
  refuse qu'un seul mot soit jeté.

```bash
npm run test:lexique-dictee
```

  **Ce que son absence a coûté, le 2026-10-26** : cent quarante noms parlés écrits et vérifiés
  contre la liste, puis la dictée lancée en rend **onze** mots manquants — dont **trois employés
  dans ces noms-là**. « atténuateur », « inharmonique » et « résonants » ne se prononçaient pas
  davantage que les mots qu'ils remplaçaient : trois composants réparés sur le papier, muets en
  vrai. Les huit autres entraient amputés dans la grammaire depuis toujours. Il **prouve que le
  modèle a été chargé** avant de conclure : le silence d'un moteur qui n'a pas démarré ressemble
  trait pour trait à celui d'une grammaire parfaite. Les avertissements sortent du **worker** de
  `vosk-browser` et non du fil principal, d'où l'attache CDP à toutes les cibles.
- **`src/docs/couverture-empreintes.test.ts`** — refuse qu'un worker de calcul existe sans être
  réclamé par un composant surveillé, ou, s'il sert le moteur ou un composant sans sortie audio, par la
  spec nommée qui en tient le résultat dans l'application ; et exige que tout dialogue de worker soit inscrit dans la
  liste qu'il consulte. Sortir un calcul du fil force donc à étendre la surveillance. **Il tient
  aussi le catalogue entier** : chaque composant est dans la base rapide ou dans la base complète,
  jamais les deux, ou déclaré dans `tests-e2e/empreintes-hors-de-portee.json` sous une raison d'une
  liste fermée, avec le détail qu'elle exige. Ce qu'une raison affirme du registre y est vérifié,
  les réglages que la base complète impose existent, et la dette « à empreindre » ne fait que
  décroître. Un composant neuf qui n'a ni l'un ni l'autre le fait tomber.
- **`tests-e2e/sommes-hors-ligne.ts`** — le relevé que le banc pose dans la page, et que les deux
  bases d'empreintes lisent : elles refusent un composant dont un rendu par `OfflineAudioContext`
  relie plus de deux sorties à une même entrée. Chromium les additionne dans un ordre qui change
  d'un rendu à l'autre, donc le dernier bit change aussi. **Le remède est `relierEnArbre`**
  (`src/audio/somme-en-arbre.ts`), et non une ligne dans `SOMMES_DECLAREES`, qui est une décision de
  Fabien. Il ne voit que les réglages et les entrées que les bases rendent : un accord de trois notes
  de « PolySynth » lui échappe, et c'est accepté (décision O4-B, 2026-12-20).
- **`tests-e2e/banc-mesure.ts`** — l'instrument de mesure d'un composant, qui porte cinq précautions
  écrites en tête de fichier : prouver la version chargée, un composant par page neuve, mesurer le
  gel par `MessageChannel` (zéro message signifie un gel **total**, non l'absence de gel), une
  entrée déterministe, et canoniser les choix comme le moteur le fait. **Ne pas improviser un script
  de mesure : employer ce banc**, par le guichet qui le rend joignable sur un seul composant :

```bash
COMPOSANT=echo-ping-pong npm run mesurer
```

  Il rend la durée, le gel du fil, le message du nœud et l'empreinte de chaque sortie, et son code de
  sortie vaut un si le composant lève. `PARAMETRES` prend un objet JSON de réglages, `MARQUEURS` une
  liste de motifs à chercher dans la source exécutée, `ENTREES` les rangs d'entrée à nourrir, et
  `HORS_LIGNE=1` coupe toute requête qui ne vise pas le serveur local, en nommant celles qu'il a
  coupées : c'est ce qui dit qu'un composant annoncé local l'est vraiment.
- **Comparer une famille** plutôt que de l'affirmer. Devant huit réverbérations, la question n'est
  pas ce que fait chacune mais **laquelle, et pourquoi pas une autre** — et cette réponse n'est dans
  aucun fichier : le registre dit les ports et les réglages, il ne dit pas que l'une allonge le son
  trois fois et l'autre pas du tout. Elle se **mesure**, sur le même banc et le même son d'essai :

```bash
FAMILLE=Réverbération npm run comparer
COMPOSANTS=echo,echo-ping-pong,delay-stereo npm run comparer
```

  Il rend ce qui les sépare — durée rendue, couleur, écart à l'entrée, largeur stéréo, masse et forme
  schaefferiennes, coût — classé par ce que chaque axe dépasse de son propre seuil, puis ce qu'elles
  ont en commun. **Ne jamais écrire cette comparaison à la main** : une seconde description tenue à
  côté du dépôt vieillit sans que rien ne le dise, et c'est la faute que ce dépôt paie le plus cher.
- **Écouter**, parce que ce logiciel produit des sons et non des graphes. Les quatre verbes
  précédents rendent du texte ; celui-ci rend des WAV, sur le même son d'essai déterministe :

```bash
COMPOSANT=reverbe-hachee npm run ecouter
FAMILLE=Écho npm run ecouter
```

  Les fichiers vont dans `ECOUTE/`, une sortie audio par fichier, **toujours suffixée de son rang** —
  sans quoi un composant à deux sorties en écraserait une sans rien dire. Le son d'essai part avec,
  sous `_entree.wav` : on ne juge pas un effet sans entendre ce qui y est entré.
- **Exécuter un graphe entier**, parce que les cinq verbes précédents ne voient qu'un composant
  **isolé** sur un banc, ou un registre. Un défaut né de la **rencontre** de deux composants n'est
  visible que d'ici — et le défaut des cent trente cents de « Étaler sur le clavier » en était un :
  deux chemins de construction de banque dont chacun, pris seul, était juste.

```bash
GRAPHE=un-son-projete-en-microtonal npm run executer
GRAPHE=exemples/canon-de-proportions.json npm run executer
GPU=1 GRAPHE=work/un-graphe-avec-coconet.json npm run executer
```

  `GPU=1` lance Chromium avec la carte graphique, sous Windows, comme l'épreuve de Coconet : sans elle,
  le WebGL de Chromium sans tête est logiciel, et un réseau de Magenta y passe dix fois plus de temps.
  Un run ne dure pas plus de 180 s : un graphe plus long se découpe.

  Il rend l'état et le message de **chaque** nœud — pas seulement de ceux qui ont levé, car un nœud
  « Terminé » qui ne fait rien entendre est le symptôme d'un câble oublié — puis écrit dans
  `EXECUTION/<graphe>/` le WAV de chaque aperçu, suffixé de son rang, avec son rapport. Son code de
  sortie vaut un si un nœud a levé, jamais sur ce qu'on a entendu : exécuter n'est pas juger.

  **Le pilotage est dans `tests-e2e/pilote-graphe.ts`, et ne se recopie pas.** Semer un graphe,
  presser Lancer, savoir quand le run est fini et quand les aperçus se sont posés : six
  corrections y sont écrites, chacune payée d'une mesure fausse. `empreintes-exemples.spec.ts`
  l'emploie aussi, et c'est tout ce qui les sépare.
- **Entendre tout le catalogue d'un coup**, parce que savoir ce que fait un composant qu'on n'a
  jamais employé demandait encore de le poser, de le câbler et de le lancer — cinq cents fois ce
  geste. Un clip par sortie audio, tous sur **le même son**, et ce son seul sous `_reference.wav` :

```bash
CATALOGUE=1 npm run catalogue
CATALOGUE=1 COMPOSANTS=reverbe-hachee,distorsion npm run catalogue
```

  **Quatre décisions le définissent, et elles sont de Fabien.** Le son de référence est un fichier
  versionné, `tests-e2e/son-de-reference.wav`, et **non** le son d'essai du banc : celui-ci est fait
  pour mesurer, et une réverbération sur deux sinus ne dit rien à l'oreille. Les clips sont en
  **32 bits flottants**, bornés à **six secondes** — une sortie ne fait pas la durée de son entrée,
  mesuré : deux secondes à l'entrée de `paulstretch` en rendent 16,043 — et le son est rééchantillonné
  à 48 kHz pour que deux clips voisins se comparent. **Le relevé dit toujours les deux durées**,
  celle qu'on entend et celle qui a été rendue.

  **Ce son plafonne à 12 kHz**, étant échantillonné à 24 kHz : aucun composant qui agit dans l'octave
  du haut ne montrera quoi que ce soit ici. C'est le périmètre du catalogue, et il est écrit.

  **Ce n'est pas un garde** : il ne tombe que si l'instrument est cassé, aucun clip produit. Un
  composant qui demande un modèle absent ou l'application de bureau n'est pas une faute ; le relevé
  le dit, nœud par nœud, dans `CATALOGUE/catalogue.json`.

  **Le dernier catalogue rendu vit sur la release `assets`**, plutôt que dans git : 312 Mo de clips,
  194 Mio compressés. Il se récupère sans le refabriquer, ce qui coûte vingt-deux minutes :

```bash
gh release download assets -p catalogue-sonore-2026-10-25.zip
sha256sum catalogue-sonore-2026-10-25.zip   # 6aa1fc8233d19a664644e70a27e1eb9d3b4b9959c7e5871128b05ee97853f5c4
```

  **SON NOM PORTE SA DATE, ET C'EST LA RÈGLE DU DÉPÔT QUI LE VEUT** : `gh release upload` est lancé
  sans `--clobber`, de sorte qu'un asset de même nom au contenu différent est refusé — les
  installations vérifient une empreinte, et deux contenus sous un seul nom la feraient mentir. Un
  catalogue régénéré change donc de nom, et l'ancien reste téléchargeable tel qu'il a été entendu.
  Le relevé de ce catalogue-ci, daté du 2026-10-25 : **367** des composants qui rendaient alors de
  l'audio, **288 clips**, zéro erreur, 89 sans sortie audio.
- **Faire varier un réglage**, parce que **ce qui est intéressant n'est pas un son mais une
  différence entre au moins deux**. C'est Fabien qui l'a formulé, et c'est par ce trou qu'un défaut
  est passé : `comparer` et `écouter` savent mettre côte à côte N composants **différents**, mais
  leur `PARAMETRES` est un seul jeu appliqué à **tous** les membres. Un composant à trois valeurs
  d'un même curseur leur était hors d'atteinte — et « Déréverbération » y a caché un réglage presque
  inerte pendant toute sa vie.

```bash
COMPOSANT=dereverberation REGLAGE=Mémoire VALEURS=5,10,20 npm run varier
COMPOSANT=distorsion REGLAGE=Drive VALEURS=0,25,50,75,100 npm run varier
COMPOSANT=dereverberation REGLAGE=Mémoire VALEURS=5,20 SON=un/son/reverbere.wav npm run varier
```

  **Il rend un tableau par tranches** — une ligne par demi-seconde, une colonne par valeur, plus
  celle de l'entrée — et **deux relevés qu'il ne faut pas confondre** : ce que le composant *fait*,
  écart le plus grand à l'entrée, et ce que le réglage *change*, écart à la première valeur. Un
  réglage qui ne bouge ni l'énergie ni la crête de plus d'un demi-décibel est **déclaré inerte**.

  **LE RÉSUMÉ NE CHERCHE QUE DANS CE QUI S'ENTEND**, soixante décibels sous la tranche la plus forte
  de l'entrée. Sans cette borne il annonçait le même « −40 dB » pour trois réglages différents, dans
  la seule tranche inaudible du fichier : c'est la troisième fois que ce dépôt paie un nombre unique
  pris sur un signal qui décroît.

  **Et une variation n'est visible que sur une matière que le composant peut travailler.** Sur le
  son de référence, qui est sec, faire varier une déréverbération ne montre rien. `SON=` est là pour
  cela.
- **Vérifier qu'une graine tient**, parce qu'un contrat structurel ne mesure pas le son.
  `src/docs/contrat-graines.test.ts` tient huit cas — rôle déclaré, plage, idempotence du moteur —
  et **aucun ne lance le composant**. C'est par là que « Boîte à groove » est passée : déclaration
  juste, message annonçant « graine 4242 », et deux sons différents.

```bash
npm run graines
COMPOSANTS=boite-groove,markov-midi npm run graines
```

  Il lance chaque composant à graine fixée **deux fois** et compare ce qu'il entend. La liste vient
  du rôle `graine: true` au **registre**, jamais du libellé, et la valeur est ramenée dans la plage
  du réglage. Le registre porte **120 composants à graine** depuis le 2026-12-21, six composants du
  « Générateur de modèle » étant nés avec la leur ; les trois composants
  midigenai l'étaient le 2026-12-20 ; « Rebond sonore » et « Billard sonore » l'avaient reçue le 2026-12-18 ; « Chanter une mélodie » et les deux composants
  SkyTNT étaient nés avec la leur le 2026-12-17 ; « Texte → image (Klein) » l'était le même jour ;
  « Composer un MIDI » l'était le 2026-12-05,
  « Composer à la SoundHelix » ayant gagné la sienne le
  2026-11-29 en se réglant par styles ; les accords joués et
  la gamme jouée ayant gagné la leur le 2026-11-14, la corde pincée la sienne le lendemain, le
  « Dither » étant né avec la sienne le même jour, « Harmoniser (Coconet) », « Harmoniser à quatre
  voix » et « Apprendre sur un corpus » avec la leur le 2026-11-22, la « Corde de Karplus-Strong »
  avec la sienne le 2026-11-27, « Harmonie par motifs », « Matrice d'activité », « Motif au hasard »,
  « Motif par fragments », « Mélodie sur l'harmonie » et « Motif conditionnel » avec la leur le
  2026-11-28. Relevé sur les
  89 d'avant : 59 comparés sur le son,
  zéro infidèle ; 88 en 14,6 min, et « Texte → image (MOSS) » passé seul le 2026-10-28, rangé sans
  sortie audio. « Dither » passé seul le 2026-11-15 : comparé sur le son, fidèle.
  Un composant sans sortie audio ou qui lève est **distingué** d'une graine infidèle.
- **Lire ce que les composants disent en anglais**, parce qu'un message composé à l'exécution
  n'est ni dans le registre ni dans le dictionnaire, et que `anglais-registre.test.ts` ne le voit
  donc pas. C'est par là que « C majeur · 15 neurones · graine 4242 » et « 71,9 s · 8,0 × » sont
  arrivés dans le film de présentation anglais.

```bash
ANGLAIS=1 npm run messages-anglais
COMPOSANTS=boite-groove,paulstretch npm run messages-anglais
```

  Il lance chaque fiche du registre sur le banc, l'interface en anglais, une seconde fois avec
  toutes ses entrées nourries quand elle en a plusieurs, et passe le message et l'erreur au
  détecteur de `src/docs/detecteur-francais.ts`, le même que celui du registre. Le relevé se dit en
  trois classes, avec ce qui a rendu un message, ce qui a levé et ce qui a dépassé son délai.
  **Ce qu'il ne voit pas** : le message de réussite d'un composant qui refuse son entrée d'essai ou
  demande un modèle absent, et tout mot français qui n'est pas dans la liste du détecteur. Pour ce
  second trou, le relevé du 2026-10-29 a été fait dans les deux langues et comparé : un message
  identique en anglais et en français, chiffres retirés, est un message qui ne se traduit pas.
- **Régénérer les tables** après toute modification qui les concerne :

```bash
npm run docs:components && npm run docs:lignes && npm run docs:dependances && npm run docs:interface && npm run docs:modulables && npm run docs:compatibilite
```

- **`COMPATIBILITE.json` + `src/docs/compatibilite.test.ts`** — le contrat de chaque composant au
  dernier commit, tel qu'un graphe enregistré en dépend : ports par rang, réglages par nom, défaut,
  bornes, unité, graine, valeurs de choix, les cinq migrations (`nomsHerites`, `optionsHeritees`,
  `anciensReglages`, `reglagesScindes`, `ALIAS`) et une version de contrat. Le garde range chaque
  écart au registre en **compatible**, qui ne demande que `npm run docs:compatibilite`, ou en **rupture** : ce qu'un
  graphe déjà enregistré perd ou change en s'ouvrant. Une rupture fait échouer la suite tant
  qu'elle n'a ni sa migration dans le code ni sa déclaration, raison écrite, dans
  `src/docs/ruptures-declarees.json`, et la régénération refuse alors d'écrire. **Il ne mesure pas
  le son** : un réglage ajouté est compatible si son défaut rend l'ancien son, et ce sont les
  empreintes qui le disent.

**Un défaut qui revient se contractualise.** Le corriger ne suffit pas : il doit devenir un test
permanent, et ce test doit être **prouvé en plantant la faute** qu'il est censé attraper. Un garde
jamais vu rouge ne garde rien.

## 6. Les pièges relevés, et comment ne pas y retomber

- **Un identifiant interne n'est pas un texte d'interface.** L'identifiant enregistré `noeud-3` porte un préfixe français : l'interface anglaise ne le montre pas brut. Toute valeur venue des données (identifiant, clé, message ou libellé composé) qui s'affiche passe par une transformation ou une traduction. `src/docs/vues-anglais.test.ts` ne voit que les littéraux du JSX, pas un texte composé affiché par une variable ; un cas de rendu en anglais est donc requis pour ces valeurs.
- **Le substitut pris pour la propriété.** `grep AudioBuffer` n'est pas « dépend du Web Audio » ;
  `rmsApres < rmsAvant` n'est pas « le bruit a été retiré ». `DEPENDANCES-AUDIO.md` dit la classe de
  chaque module audio — *rendu*, *récipient*, *pur* : la lire au lieu de la deviner.
- **Un garde cherche une FORME, jamais un nom.** Chercher un nom de fonction là où c'est l'import
  qui dit la dépendance a laissé passer des cas entiers.
- **Un balayage du catalogue se fait en trois classes, jamais en une** : les composants audio vers
  audio, ceux qui prennent de l'audio sans en rendre, et ceux sans entrée audio. Un relevé publié
  sur la seule première classe a manqué les deux pires cas du dépôt. Tout chiffre annoncé sur « le
  catalogue » porte le dénominateur de ce qui a été balayé.
- **L'instrument qui mesure sa propre cécité.** Avant de croire un banc, lui faire mesurer un cas
  dont la réponse est déjà connue. Un banc de conformité porte une assertion sur le nombre de cas
  réellement éprouvés, sinon il passe au vert en n'exerçant plus rien.
- **Les séquences d'échappement.** Les outils d'écriture et les heredocs écrivent de **vrais**
  caractères de contrôle : un `\n` voulu littéral doit passer par une construction explicite.
  `src/docs/caracteres-controle.test.ts` attrape ce qui aurait filé.
- **Un champ posé sur un nœud est perdu à la sauvegarde** tant qu'il n'est pas déclaré dans
  `src/core/saisies.ts`, dont la table pilote les deux bouts de la persistance.
- **Le hasard se tire du générateur commun** (`src/core/hasard.ts`), jamais d'un générateur local :
  quinze modules avaient écrit le leur, et il perdait ses bits de poids faible.
- **Un diagnostic s'annonce avec l'expérience qui le réfuterait**, énoncée et exécutée dans le même
  geste.

## 7. Où lire le reste

| Besoin | Fichier |
|---|---|
| Ajouter un composant | `ADDING-A-NODE.md` |
| En retirer un | `REMOVING-A-NODE.md` |
| Réutiliser le cœur pour un autre domaine | `PORTING-A-DOMAIN.md` |
| Comprendre les couches et leurs frontières | `ARCHITECTURE.md`, `APP-BREAKDOWN.md` |
| Savoir ce qu'une modification touche, quels gardes la tiennent et quelles épreuves relancer | `IMPACT.md` |
| Savoir ce que fait chaque composant | `COMPONENTS.md` (généré) |
| Savoir ce qu'un module audio peut quitter le fil | `DEPENDANCES-AUDIO.md` (généré) |
| Savoir quel composant une table partagée touche | `INTERFACE.md` (généré) |
| Taille des fichiers, norme de 200 à 400 lignes de code, **contraignante** | `src/docs/generer-compte-lignes.test.ts` ; `npm run docs:lignes` pour la table, engendrée à la demande et hors du dépôt |
| Lire le catalogue en **données** plutôt qu'en prose | `npm run decrire` écrit `DESCRIPTION.json` : ports, contenus, réglages et leurs bornes, sans les notices, engendré à la demande et hors du dépôt |
| Relire un graphe **écrit à la main** avant de le lancer | `GRAPHE=chemin.json npm run valider` : contenus mal branchés, fiches inconnues, entrées obligatoires en l'air, câbles vers un port que la fiche n'a pas, poignées illisibles ou absentes, chaque câble nommé avec ce que le moteur en fera (`PORTING-A-DOMAIN.md` §3) |
| Mesurer **un composant** sans improviser de script | `COMPOSANT=id npm run mesurer` : durée, gel du fil, message, empreinte de chaque sortie, par le banc et ses cinq précautions |
| Choisir **entre des composants** qui couvrent le même besoin | `FAMILLE=nom npm run comparer` : ce qui les sépare et de combien, mesuré sur le même son d'essai — jamais écrit à la main |
| **Entendre** ce qu'un composant ou une famille produit | `COMPOSANT=id npm run ecouter`, ou `FAMILLE=nom` : des WAV dans `ECOUTE/`, le son d'essai sec avec eux |
| **Lancer un graphe entier** et entendre ce qu'il rend | `GRAPHE=nom npm run executer` : l'état et le message de chaque nœud, le WAV de chaque aperçu dans `EXECUTION/` — le seul verbe qui voie des composants **câblés ensemble** |
| **Entendre tout le catalogue** sur un même son | `CATALOGUE=1 npm run catalogue` : un clip par sortie des 396 composants qui rendent de l'audio, bornés à six secondes, dans `CATALOGUE/` avec leur manifeste |
| Savoir **ce qu'un réglage change**, et non ce qu'il vaut | `COMPOSANT=id REGLAGE=nom VALEURS=a,b,c npm run varier` : un clip par valeur, un tableau par tranches avec la colonne de l'entrée, et le réglage déclaré **inerte** s'il ne bouge ni l'énergie ni la crête |
| Vérifier qu'**aucun message ne reste en français** dans l'interface anglaise | `ANGLAIS=1 npm run messages-anglais` : chaque fiche lancée sur le banc en anglais, son message et son erreur passés au détecteur du registre — le texte en dur des vues est tenu par `src/docs/vues-anglais.test.ts` |
| Vérifier qu'une **graine déclarée tient**, sur le son | `npm run graines` : chaque composant à graine lancé deux fois à la même graine, empreintes comparées — le contrat structurel des graines ne regarde pas le son |
| Savoir si un **réglage reste inerte sous une valeur** d'un autre réglage à choix | `npm run croisement` : chaque nœud à choix lancé sous chaque valeur de chacun de ses réglages à choix, chacun de ses autres réglages déplacé, au banc de node, les durées bornées à huit secondes ; le ramasse-miettes exposé (`--execArgv=--expose-gc`), sans quoi la passe refuse de partir ; le relevé dans `CROISEMENT/croisement.md` et `.json`, borné à quelques nœuds par `CROISEMENT_FICHES=a,b` ; une inertie ou une coïncidence ni déclarée ni dans la dette de `src/audio/croisement-dette.json` le fait tomber |
| Ce qui a été fait, avec les chiffres | `CHANGELOG.md`, et `changelog.d/` pour ce qui n'y est pas encore versé |

La documentation la plus dense n'est pas dans ces fichiers mais **en tête des modules** : chaque
fichier de `src/audio/`, `src/core/` et `src/plugins/` porte en commentaire ce qu'il fait, pourquoi
il est écrit ainsi, et quelle faute son écriture actuelle empêche. Les lire avant de les modifier
épargne de refaire une erreur déjà payée.
