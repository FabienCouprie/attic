### Changed

- **L'EN-TÊTE DE `BUILD-LINUX.md` NE DIT PLUS QUE RIEN N'EST FAIT : IL DIT CE QUI EST PUBLIÉ, CE QUI EST ÉPROUVÉ ET CE QUI RESTE.** Décision de Fabien du 2026-12-13 (« Oui, réécris-le »). L'en-tête disait que le dépôt ne produisait qu'un installeur Windows et que rien de ce qui suit n'était fait, alors que chaque release publie une AppImage depuis la v5.1.2.
  - **Ce qu'il dit désormais**, chaque fait relevé le 2026-12-13 :
    - le document est le plan écrit le 2026-11-02, sans rien construire ni lancer sous Linux ;
    - depuis la v5.1.2 (2026-11-05), chaque release publie une AppImage pour Linux x86-64, construite sur `ubuntu-24.04` par le job `release-linux` (né le 2026-11-04, c6a7244f) ;
    - depuis le 2026-12-06 (c6e01c5f), ce job lance l'application dépliée sous `xvfb-run`, sans le bac à sable de Chromium, avant de publier. Ce lancement n'a tourné qu'à l'essai du 2026-12-06, sans publication : 4 paquets chargés, la page montée, 100 fonctions sur le pont, d'après le journal du job. Les AppImage 5.1.2 et 5.1.3 lui sont antérieures ;
    - reste ce que liste le § 12, d'abord les contrôles du § 9 sur une machine Linux.
  - **Ce qui n'est pas touché.** Le § 1 donne encore pour bloquant le défaut des `.so`, corrigé selon le § 4.1 ; l'en-tête le signale, sans le réécrire.
  - **Vérifié** : les releases et leurs AppImage par `gh release view`, les exécutions du workflow par `gh run list`, et le lancement dans le journal du job Linux de l'essai du 2026-12-06. Les gardes de `src/docs` et `scripts/verser-changelog.test.ts`, sur master `5364797c` : 1 030 cas verts et 7 sautés. Rien d'exécuté n'a changé : rien à vérifier dans l'application.
