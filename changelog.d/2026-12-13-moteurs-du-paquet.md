### Security

- **LE CODE DES MOTEURS D'INFÉRENCE VIENT DE L'APPLICATION, ET PLUS DU RÉSEAU.** Décision D2-A de
  Fabien du 2026-12-13 (« Oui, corrige D2 »). Plusieurs nœuds prenaient sur un CDN, au premier
  emploi, le code de leur moteur, alors que l'application le livre : Whisper, SpeechT5, MMS-TTS, la
  légende d'image, la génération de texte (et la couleur Suno), la traduction, l'OCR.
  - **Ce qui se passait, mesuré dans l'application construite**, réseau coupé, le 2026-12-13.
    Whisper, SpeechT5 et MMS-TTS tombaient sur « no available backend found » alors que leur modèle
    était livré. L'OCR tombait avant même de lire l'image.
  - **Ce qui change.**
    - Les cinq workers de Transformers.js posent le moteur ONNX livré avec la bibliothèque, à sa
      version exacte (`src/workers/moteur-onnx-transformers.js`, neuf).
    - L'OCR lance l'ouvrier et le cœur de Tesseract livrés avec l'application (`src/plugins/ocr.ts`).
    - La politique de sécurité de la page n'admet plus aucun script venu d'un hôte distant
      (`electron/politique-securite.cjs`).
  - **Ce qui se voit.** Réseau coupé, Whisper transcrit quand son modèle est livré. L'OCR, dont les
    langues se téléchargent au premier emploi, dit son échec au lieu de rester figé sur « loading
    language traineddata 0% ».
  - **Pas changé.** Les langues de l'OCR et les modèles non livrés se téléchargent encore au premier
    emploi : ce sont des données, pas du code.
  - **Tenu par**
    - `src/workers/moteur-onnx-transformers.test.ts` (neuf, 6 cas) : tout fichier qui importe
      Transformers.js pose le moteur livré, le moteur est présent à la version que la bibliothèque
      attend, les deux chemins de Tesseract existent et le cœur porte son wasm ;
    - un cas neuf de `electron/politique-securite.test.ts` ;
    - `tests-e2e/moteurs-du-paquet-dans-application.spec.ts` (neuf), qui lance l'application
      construite réseau coupé et relève chaque requête coupée.
  - **Trois défauts plantés** ont chacun fait tomber leur cas : un worker sans le moteur livré, le
    CDN remis dans la politique, le cœur de Tesseract sans son wasm.
  - **Vérifié**
    - `npx tsc -b` ne relève que les trois erreurs de `src/ui/ouverture-gardee.ts`, venues de master
      depuis la fusion de la PR #664 et étrangères à ce changement. `npx oxlint` est sans erreur.
    - La passe complète, en 657 s : 15 896 cas verts, 49 sautés, 5 rouges. Les 5 rouges sont ceux de
      la même cassure de master (`ouverture-gardee`, `reprise-sous-garde`).
    - Dans l'application construite, réseau coupé, l'épreuve neuve passe ses deux cas :
      - l'OCR ne demande au réseau que ses sept langues, puis tombe sans exception et ferme son
        ouvrier ;
      - Whisper rend son texte, sans une seule requête coupée.
    - Les épreuves Electron voisines passent : la politique de sécurité, le mode hors ligne, le pont,
      les inférences ONNX de la page.
    - En développement, sur un Vite à part, SpeechT5 et MMS-TTS synthétisent avec le moteur servi par
      Vite, sans une requête distante.
    - L'exe construit comme la publication (forme dépliée) : ses 34 modules sont présents, il se
      lance, et l'épreuve neuve y passe ses deux cas, le modèle de Whisper pris dans ses ressources.
