### Fixed

- **LA CAPTURE MIDI S'OUVRE DE NOUVEAU DANS L'APPLICATION.** Electron 43 nomme `midiSysex` la demande
  d'un simple `requestMIDIAccess()`. La liste des permissions n'accordait que `midi`, si bien que
  l'inspecteur de la « Capture MIDI » affichait « MIDI non disponible : … accès refusé ». Mesuré le
  2026-12-13 dans l'application construite. `midiSysex` rejoint la liste, pour le seul cadre principal
  d'une page de l'application (voir l'entrée de sécurité). `prise-midi-dans-application.spec.ts`
  simule l'accès MIDI dans un navigateur, et ne pouvait pas le voir.

### Security

- **UNE PERMISSION NE S'ACCORDE QU'AU CADRE PRINCIPAL D'UNE PAGE DE L'APPLICATION, ET LA VÉRIFICATION
  DIT LA MÊME CHOSE QUE LA DEMANDE.** Décision D5-A de Fabien du 2026-12-13 (« Oui, A »).
  - **Avant.** Le gestionnaire de `main.cjs` jugeait le type de la permission, et non le demandeur.
    Aucun gestionnaire ne répondait aux vérifications, si bien que `navigator.permissions.query`
    répondait « granted » à tout.
  - **`electron/permissions.cjs`** (neuf) pose une seule règle sur les demandes et sur les
    vérifications de la session par défaut. Les types de la liste ne vont qu'au cadre principal
    d'une page de l'application, selon la règle du pont (`navigation-et-pont.cjs`). Un sous-cadre,
    une page du disque ou du web n'obtient rien. `main.cjs` perd sa liste et son gestionnaire.
  - **Tenu par**
    - `electron/permissions.test.ts` (neuf, 12 cas) : la décision par demandeur et par type, en
      construit comme en développement ; le repli d'un cadre principal sans adresse ; la même
      réponse à la demande et à la vérification ; la pose dans `main.cjs` ; nul autre gestionnaire
      que celui de la session de l'impression, qui refuse tout.
    - `tests-e2e/permissions-dans-application.spec.ts` (neuf, 1 cas), sur l'application construite,
      avec un faux micro. Le document obtient le micro, le nom de ses micros, le MIDI et le stockage
      persistant, et se voit refuser les notifications. Un cadre muni de `allow=` atteint le
      gestionnaire et n'obtient rien. `permissions.query` dit vrai.
  - **Quatre défauts plantés** font tomber les deux gardes ou l'une d'elles :
    - `midiSysex` retiré de la liste ;
    - une décision qui ne juge que le type ;
    - pas de gestionnaire de vérification ;
    - `main.cjs` qui ne pose pas la règle.
