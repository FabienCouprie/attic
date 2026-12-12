# `changelog.d/` : les entrées du CHANGELOG en attente de versement

**Une pull request n'écrit pas dans `CHANGELOG.md` : elle ajoute ici un fichier neuf, son
fragment.** Chaque pull request écrivait son entrée en tête de la même section de
`## [Unreleased]`, et chaque fusion dans `master` remettait donc en conflit toutes les autres. Deux
fichiers neufs n'entrent jamais en conflit. `CHANGELOG.md` n'évolue plus que par le versement, sur
l'ordre de Fabien. Le contrat `scripts/contrat-changelog.mjs` (`AGENTS.md`, section 3) refuse le
reste.

## Le nom

`AAAA-MM-JJ-<sujet>.md` : la date du jour où le fragment est écrit, puis un sujet en minuscules
ASCII, chiffres et tirets.

```text
changelog.d/2026-12-12-fragments-du-changelog.md
```

Le sujet distingue le fragment des autres du même jour. S'il est déjà pris, en choisir un autre.

## Le contenu

Les entrées telles qu'elles seront dans le CHANGELOG, mot pour mot, sous le titre de leur section :
`### Added`, `### Changed`, `### Removed`, `### Fixed` ou `### Security`. Le versement ne réécrit
rien.

```markdown
### Fixed

- **CE QUI EST CORRIGÉ, EN CAPITALES.** Demande de Fabien du 2026-12-12 (« ses mots »). Ce qui se
  passait, en une phrase.
  - **Ce qui change.** …
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète en …, N fichiers
    et N cas.
```

- **Une entrée** commence par `- **` en colonne 0 : un titre en gras, puis le texte.
- **Ses détails** sont des sous-puces décalées de deux espaces.
- **Les entrées sont séparées** par une ligne vide.
- **Un changement qui touche deux sections** reste un seul fragment, avec deux titres : une entrée
  sous `### Added`, par exemple, et sa correction sous `### Fixed`. Le renvoi de l'une à l'autre
  (« voir « Fixed » ») reste dans le même fichier.
- **Les chiffres** sont ceux que la session a relevés, comme le veut l'étape 4 de l'ordre de
  vérification (`AGENTS.md`, section 1).

Un fragment se corrige comme tout fichier de la branche tant qu'il n'est pas versé. Un commentaire
du code peut renvoyer au CHANGELOG : l'entrée y sera après le versement.

## Ce qui est refusé

Par le versement, qui n'écrit alors rien, et par `scripts/verser-changelog.test.ts`, qui fait
rougir l'intégration continue de la pull request qui apporte le fragment :

- un nom hors de la forme `AAAA-MM-JJ-<sujet>.md`, ou une date qui n'existe pas ;
- du texte avant le premier titre de section ;
- un titre autre que les cinq sections ;
- une section vide, ou la même section deux fois dans le fragment ;
- une entrée qui ne commence pas par `- **` en colonne 0 ;
- un titre `#` ou `##`, qui casserait la structure du CHANGELOG ;
- une entrée dont la première ligne est déjà dans le CHANGELOG ou dans un autre fragment.

`npm run changelog:essai` lit chaque fragment comme le versement le lira, et dit chaque faute avec
son fichier et sa ligne.

## Le versement, sur l'ordre de Fabien

Sur une branche `changelog/…`, dans une pull request à part, avant une version ou quand il le
demande :

```bash
npm run changelog:essai
```

```bash
npm run changelog:verser
```

Le premier montre ce qui serait versé, sans rien écrire. Le second verse chaque entrée en tête de sa
section de `## [Unreleased]`, crée une section absente à sa place, puis retire les fragments versés.
Ce README reste.

- **L'ordre** : la date la plus récente d'abord, puis, à date égale, le sujet dans l'ordre
  alphabétique. Les entrées d'un même fragment gardent leur ordre, et toutes passent au-dessus de
  celles déjà versées.
- **Tout ou rien** : une seule faute dans un seul fragment, et rien n'est écrit ni retiré.

Sur une branche `changelog/…`, le contrat laisse aussi passer la publication d'une version, qui
renomme `## [Unreleased]` à la main, et la correction d'une entrée déjà versée.
