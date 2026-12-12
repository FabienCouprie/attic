### Fixed

- **UN SECOND LANCEMENT D'ATTIC RAMÈNE LA FENÊTRE OUVERTE, AU LIEU DE DÉMARRER UNE INSTANCE SANS SAUVEGARDE QUI FAISAIT MENTIR LE JOURNAL.** Décision D13-A de Fabien du 2026-12-12, prise sur la mesure du même jour.
  - **Ce qui se passait, mesuré dans l'application** (Electron, deux instances sur un même profil jetable). Rien n'empêchait un second lancement, par un double-clic ou le menu Démarrer, de démarrer une seconde instance sur le profil de la première.
    - La seconde partait d'un graphe vide, sans voir l'en-cours de la première. Son stockage ne vivait qu'en mémoire : un graphe qu'on y faisait était perdu à sa fermeture, même propre. Rien à l'écran ne le disait.
    - Le journal s'y trompait dans les deux sens. Au second lancement, il écrivait que « la séance précédente s'est arrêtée sans se fermer » alors que la première tournait. Et quand la seconde se fermait proprement après la mort brutale de la première, cette mort n'était pas dite au lancement suivant.
    - Relevé le 2026-11-08, non remesuré : un processus qui démarre sur un profil efface les fichiers de blobs des autres sessions, et les aperçus de la première perdent leurs octets.
  - **La correction** (`electron/instance-unique.cjs`, neuf) : un verrou d'instance unique, pris sur le profil.
    - Le second lancement se ferme aussitôt. La fenêtre ouverte revient au premier plan, restaurée si elle était réduite, et le journal porte « second lancement : la fenêtre ouverte revient au premier plan ».
    - Le verrou se pose dans `main.cjs` après le choix du profil, sans quoi le développement prendrait celui de l'application installée, et avant le journal et toute écriture dans le profil, sans quoi la seconde instance écrirait encore son faux constat avant de partir.
    - Deux profils distincts ont chacun leur verrou. C'est le cas de chaque épreuve e2e, qui prend un profil neuf, et du profil `attic-dev` du développement (lu dans le code, non mesuré).
  - **Éprouvé dans l'application**, Electron sur le `dist/` de l'arbre, avec un profil jetable.
    - Une première instance, sa fenêtre réduite. Une seconde lancée sur le même profil sort en 0,2 s, avec le code 0, sans écrire au journal ni toucher aux caches. La fenêtre de la première est revenue, ni réduite ni cachée, et a la main.
    - Une instance sur un autre profil démarre et tourne à côté de la première.
    - Après une fermeture propre, un lancement reprend le profil sans faux constat et retrouve le graphe.
    - **Principal de la première gelé.** Pour un gel de 20 s, le second lancement attend la fin du gel, sort, et la fenêtre revient. Pour un gel de 60 s, il abandonne au bout de 20 s et sort sans rien montrer ; la première n'est pas tuée, mais sa fenêtre ne revient pas après le gel.
  - **Tenu par** `electron/instance-unique.test.ts` (7 cas, neuf) : la pose, le retour de la fenêtre, et l'ordre dans `main.cjs`. Trois défauts plantés ont été vérifiés, et chacun fait tomber son cas : la fenêtre réduite non restaurée, `main.cjs` qui ne s'arrête pas sans le verrou, et le verrou posé après le journal.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` propre sur les fichiers touchés. Vitest sur `electron/`, `src/docs` et `scripts/` : 1 735 cas verts et un rouge, `arbre-des-dependances`, qui tient à l'arbre de travail : son `node_modules` a été installé sans scripts.
  - `electron/main.cjs` passe de 444 à 449 lignes de code : il dépassait déjà la norme, que le garde de taille ne vérifie que dans `src/`.
  - **La réserve de la fin de séance est levée.** L'entrée de la fin de séance disait que deux instances lancées sur le même profil mêlent leurs lignes dans le même fichier, faute de verrou d'instance unique. Ce verrou les empêche désormais.
