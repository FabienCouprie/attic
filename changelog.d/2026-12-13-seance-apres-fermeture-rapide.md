### Fixed

- **LE DERNIER GESTE AVANT DE FERMER L'APPLICATION EST DANS LA SÉANCE REPRISE.** Décision D38-A de
  Fabien du 2026-12-13.
  - **Avant, mesuré dans Electron** sur l'application construite, profil jetable, fermeture par la
    fenêtre comme la croix. Le processus principal ferme par `destroy()` (`fermeture-sauvegarde.cjs`) :
    ni `pagehide` ni `beforeunload` ne partaient, et le journal de séance, qui n'écrit qu'après 1,5 s
    de calme, ne se vidait jamais. La page ne faisait que la sauvegarde automatique, qui n'écrit
    l'en-cours qu'avec le fichier.
    - Un nœud déplacé 0,4 s avant de fermer un graphe sans fichier : perdu à la relance, sans un mot.
    - Un projet ouvert 0,5 s avant de fermer : la relance rendait le projet d'avant (les fichiers
      restaient intacts).
    - En témoin : ouvert 3 s avant, la relance le rendait ; un nœud déplacé dans un projet à fichier
      était gardé, la fermeture écrivant le fichier.
  - **Le correctif.** `useJournalDeSession` rend le vidage du journal ; `useSauvegardeAutomatique`
    l'appelle dans sa réponse à la demande de fermeture, après la sauvegarde, réussie ou non, et avant
    de répondre au processus principal. Après une chute, la page ne répond pas par ce chemin : D4-B
    reste tenue, et aucun graphe vide n'est écrit.
  - **Tenu par** `src/ui/hooks/fermeture-vide-le-journal.test.ts` (neuf, 5 cas), qui rend ensemble
    `useMetaComposants`, `usePersistance` et `useSauvegardeAutomatique`, comme App. Le graphe sans
    fichier, le projet fermé juste après son ouverture (fichier non réécrit), la bascule coupée, le
    projet à fichier changé, et la sauvegarde qui échoue.
  - **Après, mesuré par la même sonde** sur l'application construite avec le correctif. Le graphe
    sans fichier revient avec le nœud déplacé, et le fichier ouvert avant reste intact. Le projet
    ouvert 0,5 s avant de fermer revient, avec les deux fichiers intacts. Le projet à fichier garde son
    geste comme avant.
  - **Preuve rouge.** Sans le vidage, les quatre cas visés tombent et celui du projet à fichier
    passe ; le vidage seulement après une sauvegarde réussie, seul le cas de l'échec tombe. Fautes
    retirées, vérifié.
