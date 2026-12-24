### Security

- **`parse5` PASSE DE 8.0.1 À 8.1.1 SOUS `jsdom`, PAR LE VERROU SEUL, ET `npm audit` NE LE RELÈVE PLUS.** Relevé par
  `npm audit` le 2026-12-24, sans alerte Dependabot sur le dépôt : GHSA-wp8c-jm64-5g84 (CVE-2026-133245, haute),
  `parse5 >= 7.0.0, < 8.1.1`. Deux basses de substitution qui se suivent, U+DC00 U+DC00, sont appariées en un code
  hors plage, et l'analyse lève une `RangeError` au lieu de rendre un document.
  - **Attic ne l'exerce pas.** `parse5` n'a qu'une copie, sous `jsdom` 29.1.1, dépendance de développement ;
    `npm ls parse5 --omit=dev` est vide, aucun fichier hors des tests n'importe l'un ou l'autre, et le marqueur
    `surrogate-in-input-stream` de `parse5` est absent des 213 scripts et pages de la dernière `dist/` construite, du
    2026-12-17. `jsdom` ne sert qu'aux tests : 103
    fichiers vitest sous son environnement, les gardes HTML de `electron/politique-securite.test.ts`,
    `electron/page-du-journal.test.ts` et `tests-e2e/csp-stricte-catalogue.spec.ts`, et la passe de croisement, qui ne
    lit que du XML. Ils lisent des pages du dépôt, des chaînes que le code sous test construit et la page du serveur
    local ; un fichier lu en UTF-8 ne peut porter de basse isolée.
  - **Le défaut, vu sur la copie installée.** Une sonde hors du dépôt fait lever 8.0.1 par `new JSDOM`,
    `DOMParser` en `text/html`, `innerHTML`, `parse` et `parseFragment` (« Invalid code point 1114112 ») ; 8.1.1 n'en
    lève aucun.
  - **Ce qui change.** La plage de `jsdom`, `^8.0.1`, admet la correction : le verrou seul passe `parse5` à 8.1.1 et
    `entities`, qu'il est seul à tirer, de 8.0.0 à 9.0.0 ; `package.json` est inchangé. Les avis des versions
    candidates ont été relus : 8.0.1 et 8.1.0 portent celui-ci, 8.1.1 aucun, `entities` 8 et 9 aucun. La 8.1.1, du
    2026-11-07, porte selon ses notes de version vingt et un autres correctifs de l'analyseur, aucun sous avis
    GitHub. `entities` 9 échappe `<` et `>` dans les valeurs d'attribut quand un document est sérialisé. `jsdom` 31, qui exigerait la même version, n'est pas
    pris : deux versions majeures et Node 22.22.2 au moins, pour rien de plus.
  - **`npm audit` passe d'une vulnérabilité haute à zéro**, de toute sévérité. Mesuré par
    `npm audit --package-lock-only` sur le verrou de `master` après la correction d'`axios` (PR #847, 3f875576), puis
    sur ce même verrou avec ce changement, les deux ne touchant pas les mêmes entrées. `npm audit signatures` : 701
    signatures vérifiées.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur, 31 avertissements anciens ; les tests sous `jsdom` qui
    lisent du HTML et les gardes du verrou, 11 fichiers et 128 cas ; passe complète en 1 039 s, 1 325 fichiers et
    18 539 cas, 18 483 passés et 50 sautés, sous la passe complète d'une autre session lancée pendant la sienne. Six cas
    tombent dans quatre fichiers, dont aucun n'emploie `jsdom` : cinq par délai, le sixième juste après deux délais de
    son fichier. Relancés seuls, les quatre fichiers passent, 106 cas en 126 s ; « boite-groove·Gamme » de
    `gammes-tenues-tous.test.ts`, arrêté à 120 s dans la passe, finit en 36,2 s.
