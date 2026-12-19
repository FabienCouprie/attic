### Security

- **WEBRTC NE SORT PLUS DE LA MACHINE.** Décision D14-A de Fabien du 2026-12-14 (« Oui, A »).
  WebRTC n'est pas une requête HTTP. Ni la politique de la page, ni le filtre de la session, ni le
  mode hors ligne strict ne le voyaient : la page et le cadre des nœuds pouvaient joindre toute
  adresse par ce chemin. Attic ne se sert pas de WebRTC. La fermeture se fait là où le trafic quitte
  la machine (`electron/webrtc-ferme.cjs`), et non dans chaque page :
  - **chaque contenu** reçoit à sa création la politique `disable_non_proxied_udp` ;
  - **la session** reçoit un mandataire mort sur la machine, que seule la liste des sorties
    contourne (`contournementsDuMandataire`, tiré de `electron/sorties-de-la-page.cjs`) ;
  - les deux sont posés, et attendus, avant la première fenêtre.
  - Les requêtes de la page vers Hugging Face et jsdelivr ne passent plus par le mandataire du
    système, comme les téléchargements du processus principal.
  - **Gardes** :
    - `electron/webrtc-ferme.test.ts` : le frein, présent et à venir ; le mandataire et ses
      contournements ; l'ordre dans `main.cjs` ; aucun autre module qui les règle ;
    - `tests-e2e/webrtc-dans-application.spec.ts`, dans l'application construite et dans
      `npm run test:electron` : rien n'atteint les serveurs de l'épreuve, depuis le document, depuis
      le cadre d'un nœud installé ou depuis un cadre qu'il crée. Un témoin montre qu'ils sont
      atteints quand la fermeture est ôtée.
