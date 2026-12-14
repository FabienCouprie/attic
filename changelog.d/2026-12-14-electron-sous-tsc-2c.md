### Changed

- **`tsc -b` VÉRIFIE TOUT LE PROCESSUS PRINCIPAL.** Lot 2c du remède contre « tsc -b ne couvre que
  src/ ». `main.cjs` (près de 800 lignes), le dernier fichier exclu, entre dans
  `tsconfig.electron.json`, qui n'exclut plus rien : tous les fichiers `electron/*.cjs` sont
  vérifiés, ceux des #703 à #710 compris.
  - **22 erreurs, toutes de typage.** Treize tenaient aux `valeurs` et aux `sources` que rend
    `lireConfiguration`, nées d'un `{}` vide : elles sont typées par clé. Les options de
    `chargerConfiguration` et de `politiquePour` reçoivent leur type ; celles d'une boîte de
    dialogue, `MessageBoxOptions`.
  - **Trois transtypages commentés**, qui ne changent rien à l'exécution : les deux dialogues suivis
    passent leurs arguments aux deux surcharges d'Electron, que TypeScript ne sait pas répartir ; le
    `ReadableStream` de Node et celui que `Response` attend sont le même objet, que TypeScript, qui
    lit aussi les types du DOM, tient pour deux.
  - **Un `@ts-expect-error` commenté** : le `return` qui arrête le chargement d'une seconde instance
    est au niveau du module. Node enveloppe un module CommonJS dans une fonction et le permet ;
    TypeScript lit le fichier comme un script.
  - **Ce que cela coûte** : 5,7 s pour le projet des `.cjs`, 369 fichiers, bibliothèques comprises,
    machine chargée.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur, aucune remarque sur `electron/` ;
    vitest sur `electron/` et sur les gardes qui lisent ses sources, 100 fichiers, 1 006 cas verts.
