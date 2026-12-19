### Added

- **LES CANAUX DES MOTEURS ONT UNE FORME, LA MÊME DU PROCESSUS PRINCIPAL AU NŒUD.**
  `types/canaux-des-moteurs.ts` dit ce que chacun des 33 canaux prend et rend, et ce que les treize canaux
  d'avancement annoncent : séparer, transcrire, générer, cloner, restaurer, chanter, étiqueter. Chaque nœud
  écrivait jusque-là à la main la réponse qu'il attendait, et rien ne la comparait à celle du moteur : un champ
  renommé ne se voyait qu'à l'exécution. `tsc -b` le refuse maintenant dans le moteur, dans le préchargement et
  dans le nœud.
  - **Les copies à la main sont parties** : 25 fichiers de `src/` lisent la déclaration. Aucune copie ne
    contredisait le moteur.
  - **La dette d'`electron/` baisse** : 627 erreurs dans 29 fichiers, contre 1 133 dans 44. `ipc-moteurs.cjs` et
    quatorze autres modules en sortent. Les calculs de Stable Audio 3, de SDXS et de text2midi y restent ; seules
    leurs entrées sont typées.
  - **Aucun code exécuté n'a changé** : les 23 fichiers d'`electron/` touchés ont le même arbre syntaxique
    qu'avant, et ceux de `src/` donnent le même JavaScript.
