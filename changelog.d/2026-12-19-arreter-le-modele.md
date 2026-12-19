### Changed

- **« ARRÊTER » ARRÊTE AUSSI LE MODÈLE.** Décision de Fabien du 2026-12-19 (D74-A). Le bouton libérait la passe
  aussitôt, mais le modèle d'un nœud de texte, de traduction, de voix, de transcription ou d'image calculait
  jusqu'à sa fin pour un résultat que personne n'attendait, et le lancement suivant faisait la queue derrière
  lui. Le modèle est maintenant arrêté net, et la machine rendue.
  - **Mesuré** dans Electron sur Whisper et cinq minutes de son, arrêté pendant la transcription. Avant : un
    cœur encore pris 28 s plus tard, et la transcription relancée commençait au bout de 53 s. Maintenant : plus
    rien ne calcule 7 s après l'arrêt, et elle recommence en 5 s, rechargement compris.
  - **Le prix** : il se recharge au lancement suivant, depuis le disque. Arrêté pendant son tout premier
    téléchargement, il le reprend au début.
  - **Les nœuds** : « DistilGPT-2 », « Qwen2.5-0.5B », « Paroles multilingues (IA) », « Traduction OPUS-MT »,
    « Couleur → Son IA », les voix SpeechT5, MMS, Kokoro, « TTS Français » et Piper, les transcriptions
    Whisper et « Sherpa ASR », « Légende d'image » et « OCR ».
  - **« Vosk » n'en est pas** : son modèle sert aussi la dictée vocale, qu'un arrêt couperait.
  - **Le chemin** : `terminerSurArret` (`src/plugins/garde-worker.ts`) termine le worker et le déclare mort par
    le garde-fou, qui ferme les demandes en vol et le fait oublier.
  - **Garde** : `src/plugins/arret-net-des-modeles.test.ts` lance puis arrête chacun de ces nœuds, et refuse un
    nœud à worker gardé qui oublierait l'arrêt.
