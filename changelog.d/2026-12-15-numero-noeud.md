### Added

- **LE NUMÉRO DE CHAQUE NŒUD S'AFFICHE ENTRE SON STATUT ET SON TEMPS D'EXÉCUTION.** La ligne qui porte « En attente », « Terminé » ou l'erreur montre désormais le numéro du nœud dans le workflow.
  - **Ce qui est montré.** Le numéro seul : `3` pour un nœud enregistré sous l'identifiant interne `noeud-3`, sans le préfixe français `noeud-`, et l'identifiant tel quel pour un nœud d'un graphe importé, dans une puce monospace discrète. L'infobulle est « Numéro du nœud dans le workflow » en français et « Node number in the workflow » en anglais.
  - **Tenu par**
    - `numeroNoeud` dans `src/ui/ids.ts`, avec trois cas dans `src/ui/ids.test.ts` : `noeud-3 → 3`, un identifiant importé inchangé, et `idUnique` toujours en `noeud-N` ;
    - `src/ui/numero-noeud-rendu.test.ts`, qui monte le vrai `AtelierNode` sous `I18nProvider` en anglais avec un identifiant `noeud-3` et exige `3`, l'infobulle anglaise, l'ordre entre le libellé du statut et le temps d'exécution, et aucun `noeud-` dans la page. Vu rouge en remettant `{id}` brut : attendu `3`, reçu `noeud-3` ;
    - la puce partage la classe de style `.attic-node-temps` déjà présente, pour ne pas grossir `src/ui/atelier.css`, fichier en dette de taille.
  - **La règle écrite** : `AGENTS.md` §6 dit qu'un identifiant interne n'est pas un texte d'interface, et l'en-tête de `src/docs/vues-anglais.test.ts` nomme ce cas parmi ce que son garde statique ne voit pas.
  - **Recette dans l'application** (`npm run dev`, port 5173) : deux Oscillateur posés dans le même graphe portent `1` et `2` ; après lancement, le premier affiche « Terminé », puis `1`, puis `7 ms` dans cet ordre, et le second reste « En attente » avec son propre numéro. La bascule de langue en anglais a été vérifiée : `Done`, `1`, `5 ms`, et aucun `noeud-` dans la page.
  - **Vérifié** : `npx tsc -b` sans erreur ; `npx oxlint` sans erreur sur les fichiers touchés ; `npx vitest run src/ui/ids.test.ts src/ui/numero-noeud-rendu.test.ts src/docs/generer-compte-lignes.test.ts` verts ; les gardes voisins `src/i18n.test.ts`, `src/docs/contrat-pilote-de-graphe.test.ts` et `src/docs/vues-anglais.test.ts` passent.
