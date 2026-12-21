### Added

- **LE JOURNAL DE L'APPLICATION SE VIDE.** Demande de Fabien du 2026-12-21 (« dans le journal d'attic
  ajoute une option : vider le journal »). La fenêtre du journal, ouverte par l'icône de la barre du
  haut, a un bouton « Vider » à côté de « Copier » et d'« Ouvrir le dossier », en français et en anglais.
  - **Il demande d'abord**, dans la boîte d'Attic, « Annuler » par défaut : l'effacement est définitif,
    comme celui de tous les méta-composants du catalogue, qui demande aussi.
  - **Il efface tout** : les lignes de la fenêtre, la pastille des erreurs non vues, `plantages.log` et
    sa génération gardée, `plantages.log.1`. Rouvrir le journal ou relancer Attic ne ramène aucune
    ancienne ligne, et ce qui arrive ensuite s'affiche et s'écrit comme avant.
  - **Une chute se voit encore.** Un fichier laissé vide se relirait comme un premier lancement. Le
    vidage écrit donc une ligne, « Journal vidé. », dans le fichier seul : le lancement suivant la
    montre, reconnaît la séance fermée si une fin la suit, et la dit arrêtée d'un coup sinon.
  - **Un fichier que le disque refuse d'effacer** se dit dans la boîte et au journal, avec son nom et le
    code du système, et les lignes affichées restent. Le fichier courant est tronqué, non supprimé :
    mesuré sous Windows, un programme qui le tient ouvert en partageant l'écriture bloque la suppression
    (EBUSY) et pas la troncature.
  - **Gardes** :
    - `electron/vider-le-journal.test.ts`, sur un vrai dossier, `electron/page-du-journal.test.ts`, sur
      la page livrée, et cinq cas dans `electron/fenetre-journal.test.ts` : dix-neuf cas, vus rouges avant
      le code. Quinze défauts plantés un à un : quatorze rougissent, le quinzième ne change rien à ce que
      fait la page ;
    - `tests-e2e/vider-le-journal-dans-application.spec.ts`, dans l'application construite et sur un
      profil jetable : le geste, la relance, Attic tuée net après le vidage, le disque qui refuse. Trois
      cas verts en 12 s, et rouges sur deux défauts plantés.
  - **Vérifié** : `npx tsc -b` et `npx oxlint` à 0 ; passe vitest complète en 9,9 min, 1 282 fichiers et
    17 988 cas verts. L'exécutable installé et les autres systèmes n'ont pas été éprouvés.
