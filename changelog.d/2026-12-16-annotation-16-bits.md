### Fixed

- **L'ANNOTATION DES SEIZE BITS DANS LA BARRE D'OUTILS SE LIMITE AU SUPPORT.** Demande de Fabien du 2026-12-16 : l'infobulle de l'option « 16 bits » du sélecteur de profondeur portait encore deux phrases sur sa légèreté et son ancienneté. Elle dit désormais seulement « Disque compacte » en français et « compact disk » en anglais.
  - **Tenu par** `src/ui/profondeur-export.test.ts`, qui vérifie les deux annotations exactes, et un cas de `tests-e2e/profondeur-dans-application.spec.ts`, qui lit l'infobulle de l'option dans l'application en français puis en anglais.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur sur les fichiers touchés ; `src/ui/profondeur-export.test.ts` 7 cas verts ; Playwright `profondeur-dans-application.spec.ts -g "ANNOTATION DES SEIZE BITS"` 1 cas vert (36,1 s) ; `npm run changelog:essai` à 0.
