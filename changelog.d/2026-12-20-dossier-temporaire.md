### Added

- **LE DOSSIER DES FICHIERS TEMPORAIRES SE RÈGLE DANS « config.json », ET CE QU'UNE PANNE Y LAISSE AUSSI.** Les
  moteurs d'inférence, les nœuds Python et Julia et l'impression PDF y écrivent leurs fichiers le temps d'un
  calcul. Attic tuée net pendant ce temps les laissait pour toujours : vingt sur une machine en deux mois, 74 Mo.
  - **`dossierTemporaire`** dit où ils vont. Sans la clé, c'est le dossier temporaire du système, comme avant. Un
    dossier qui refuse l'écriture n'arrête pas le calcul : celui du système sert à sa place, et le journal le dit.
  - **`temporairesLaisses`** vaut `garder`, le défaut, ou `effacer` : Attic efface alors à son lancement ce qu'une
    séance morte a laissé. Elle n'efface que ce qu'elle a inscrit dans son profil, jamais d'après un nom.
  - Ceux qu'une version d'avant a laissés ne sont inscrits nulle part : ils restent à effacer à la main. Voir
    `CONFIGURATION.md`.
