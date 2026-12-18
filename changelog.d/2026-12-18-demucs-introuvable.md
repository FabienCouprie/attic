### Fixed

- **SANS POIDS DE DEMUCS NI RACINE DE RESSOURCES, LE MESSAGE DIT LE FICHIER CHERCHÉ.** La séparation
  répondait « fichier4s is not defined », ou « fichier6s is not defined » en six stems, au lieu de
  « Modèle de séparation introuvable : oonx/htdemucs_fp16weights.onnx ». `electron/ipc-moteurs.cjs`
  lisait deux noms hors du bloc qui les déclarait.
  - **L'application n'était pas touchée** : `main.cjs` donne toujours une racine de ressources, et le
    message dit alors le chemin complet, avant comme après. `tsc` a trouvé le défaut quand ce fichier
    est entré sous `checkJs` ; il y était noté en attente, sous un `@ts-expect-error` qui disparaît.
  - **Vérifié** par `electron/demucs-introuvable.test.ts`, quatre cas, dont deux rouges avant la
    correction.
