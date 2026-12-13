### Security

- **UNE SPEC ELECTRON TIENT QUE LE CODE D'UN NŒUD INSTALLÉ NE LIT AUCUN FICHIER DE LA MACHINE, DANS
  L'APPLICATION CONSTRUITE.** Décision D4-B de Fabien du 2026-12-13 (« Oui, B »). Les pages restent
  servies depuis `file:`, et rien du code de l'application ne change.
  - **Ce qui manquait.** `bac-a-sable-noeud.spec.ts` tient l'isolation du cadre des nœuds installés
    dans un navigateur, sur le serveur de développement. La page y vient de `http:`. Ce qu'Electron
    accorde à une page `file:` n'y était donc éprouvé nulle part.
  - **`tests-e2e/cadre-sans-fichiers-locaux-dans-application.spec.ts`** (neuf, 1 cas) lance
    l'application construite sur un profil jetable, hors ligne. Il pose un code de nœud dans le vrai
    cadre de l'application. Ce code tente de lire un fichier canari par `fetch`, par XHR et depuis un
    ouvrier qu'il crée, puis tente de lire un fichier de l'application. Tout doit être refusé.
    - Témoins : le document lit le même canari, dans le même lancement. Le cadre et son ouvrier
      lisent une adresse `data:`.
  - **Vu rouge**, par deux défauts plantés puis retirés :
    - le cadre ouvert avec `allow-same-origin` : il lit alors le canari par les trois chemins ;
    - la politique du cadre sans `worker-src blob:` : l'ouvrier ne naît pas, et le témoin le dit au
      lieu de le compter comme refusé.
