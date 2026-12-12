### Fixed

- **APRÈS UNE CHUTE DU PROCESSUS GRAPHIQUE, LE SÉPARATEUR MDX-NET REPART SUR UNE SESSION NEUVE, AU LIEU D'ÉCHOUER PUIS DE BLOQUER LE RUN SANS FIN.** Décision D16-C de Fabien du 2026-12-12, prise sur la mesure du même jour.
  - **Ce qui se passait, mesuré dans l'application** (Electron, profil jetable, WebGPU sur l'adaptateur Intel). « Séparateur IA » en MDX-Net est le seul nœud de la page qui calcule sur la carte : il demande « Auto », donc WebGPU d'abord, et le worker ONNX garde sa session d'un run à l'autre.
    - Le processus graphique de Chromium tombe, et un WebGPU neuf remarche. Mais la session gardée appartient à un appareil perdu.
    - Le run suivant échouait en 296 ms : « createBuffer failed, size (8388608) is too large for the implementation ». Le run d'après restait bloqué sur « Préparation de la session… », 109 s et plus, jusqu'à « Arrêter ». C'était reproduit à une seconde chute.
    - onnxruntime-web n'initialise son appareil qu'une fois par worker : il faut quitter le worker, et non seulement la session.
  - **D16-B, la perte de l'appareil se dit** (`audio/carte-onnx.ts`). Le worker écoute la perte de l'appareil sur lequel sa session a été créée, et l'annonce à la page. La page quitte alors le worker, même au repos (`plugins/onnx-hors-fil.ts`). Une demande en vol échoue avec la raison, au lieu d'attendre.
  - **D16-A, le filet.** Une erreur levée par une session sur la carte est tenue pour une carte perdue, et suit le même chemin. Une session repliée sur le wasm n'est pas sur la carte : ses erreurs gardent le worker.
  - Le journal garde une ligne de détail : « [attic] onnx : la carte graphique a lâché (…) ; le prochain calcul repartira sur un worker neuf. »
  - **Éprouvé dans l'application**, Electron sur le `dist/` de la branche, avec un profil jetable.
    - Le processus graphique est tombé deux fois entre deux runs. À la seconde même, la perte a été annoncée (« A valid external Instance reference no longer exists. »). Le run suivant a recréé sa session et séparé en 4,80 s puis 4,66 s, au même niveau qu'avant (−27,2 dB) ; les runs d'après ont pris 3,03 s et 2,91 s.
    - Le processus graphique est tombé pendant une séparation. Le nœud a échoué en 1,46 s avec « La carte graphique a lâché pendant le calcul (…). Le prochain lancement repartira sur une session neuve. », et le run suivant a séparé en 4,88 s.
    - D16-A n'a pas été éprouvé dans l'application : la perte y a toujours été annoncée d'abord. Il est tenu par les cas.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` propre sur les fichiers touchés. Vitest sur les cas touchés, la garde des workers, `src/workers`, l'i18n et `src/docs` : 1 198 cas verts et un rouge, la table de `DEPENDANCES-AUDIO.md`. Régénérée (`npm run docs:dependances`), elle ajoute `carte-onnx.ts`, et ses 7 cas passent.
  - **Tenu par** `audio/carte-onnx.test.ts` (5 cas, neuf) et trois cas neufs de `plugins/onnx-hors-fil.test.ts`. Cinq défauts ont été plantés en trois fois, et chaque plantage a fait tomber des cas. Sans la ligne qui fait échouer la demande en vol, le cas attend jusqu'à son délai de 60 s : c'est le blocage mesuré.
