### Changed

- **LES DOCUMENTATIONS SONT RELUES CONTRE LE CODE.** Demande de Fabien du 2026-12-21 (« tu reverra toutes les documentations
  du projet pour les compléter si besoin est »). Vingt et un documents écrits à la main sont corrigés ou complétés.
  - **`README.md`** compte les modèles tels qu'ils sont, 51, dont 46 sur la release `assets` et cinq pris à Hugging Face ;
    il présente les familles d'intelligence artificielle, l'entraînement d'un modèle MIDI, les boucles, le fichier de
    configuration, l'AppImage Linux et tous les documents du dépôt.
  - **`THIRD_PARTY.md`** crédite les bibliothèques .NET livrées avec OpenUtau.Cli, `libgomp`, le cœur de Tesseract et deux
    portages, celui de Coconet et celui de la mise en page de MOSS-Image ; il porte le texte des licences BSD et zlib.
  - **`RECENSEMENT-RESEAU.md`** dit, à côté de chaque mesure, ce qui a changé depuis.
  - **`ADDING-A-NODE.md`, `REMOVING-A-NODE.md` et `PORTING-A-DOMAIN.md`** nomment les champs, les listes et les gardes nés
    depuis leur écriture.
  - **`ARCHITECTURE.md`, `ROADMAP.md`, `IMPACT.md` et `APP-BREAKDOWN.md`** portent les relevés du 2026-12-21. Le graphe
    embarqué dans un fichier audio, que la feuille de route disait livré, y est dit retiré.
  - **`BUILD-LINUX.md`, `CONFIGURATION.md` et `SECURITY.md`** suivent OpenUtau.Cli, le déplacement du dossier des modèles et
    l'extraction des archives. `AGENTS.md`, `CLAUDE.md`, les trois documents d'étude et deux notices d'outils sont mis à
    jour.

### Fixed

- **DES NOTICES DISAIENT LEUR MODÈLE LIVRÉ AVEC L'APPLICATION, CE QU'IL N'EST PLUS DEPUIS LE 2026-10-08.** Elles disent de le
  prendre par l'icône « Récupérer les modèles IA », avec son poids. Les nœuds de parole, de Magenta, de timbre, de
  séparation, d'image et de corpus sont concernés.
  - **« Métrique » de « MIDI → ABC »** et le nombre de mots reconnus par « Prompt → graphe » sont corrigés aussi.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; les tables régénérées ; passe complète en deux moitiés
    parallèles, 1 293 fichiers et 18 059 cas, 18 003 passés, 55 sautés et un tombé, plus un fichier arrêté à sa
    préparation. Les deux passent rejoués seuls : « rendu-cooperatif-synthes » (23 cas) avait dépassé son délai sous la
    charge, et « chemin-de-modele » (17 cas) demande un fichier du modèle Whisper que l'arbre de travail n'avait pas.
  - **Non corrigé** : le message d'un nœud dont le modèle manque annonce encore à tous que le modèle est récupéré d'abord,
    ce que la plupart des nœuds ne font pas.
