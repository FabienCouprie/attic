### Fixed

- **« ARRÊTER » COUPE AUSSI LE MODÈLE QU'UN COMPOSANT EST EN TRAIN DE PRENDRE.** Demande de Fabien du 2026-12-19
  (« Corrige l'arrêt dans le téléchargement »). À sa première utilisation, un composant prend lui-même son modèle.
  « Arrêter » ne tuait que des programmes lancés, et il n'y en a pas encore à ce moment : le téléchargement allait
  au bout, plusieurs gigaoctets pour FLUX.2 [klein] ou MOSS-Image, puis le calcul partait pour un composant arrêté.
  - **Ce qui change.** Le téléchargement appartient à la fenêtre qui a lancé le composant, comme un programme : son
    « Arrêter » le coupe, et le moteur ne part pas. Ce qui est descendu se garde, et le lancement suivant le reprend.
    Celui d'une autre fenêtre n'y touche pas, ni au téléchargement lancé depuis le panneau des modèles.
  - **Six composants** : « Bruitage IA », « Composer un MIDI », « Composer un MIDI (SkyTNT) », « Chanter une
    mélodie », « Texte → image (MOSS) » et « Texte → image (Klein) ».
  - **Ce qui ne se coupe pas** : la relecture de l'empreinte et le dépliage d'une archive vont au bout, car un modèle
    déplié à moitié passerait pour présent. Le composant rend la main sans les attendre, et un second
    téléchargement est refusé jusque-là.
  - **Un arrêt avant la réponse du serveur** laissait descendre le fichier entier avant de l'abandonner, depuis le
    panneau des modèles aussi. La connexion se ferme maintenant aussitôt.
  - **Vérifié** dans Electron, de faux modèles de 24 Mo servis par la machine : quatre composants arrêtés à un tiers
    du premier fichier rendent la main en 45 à 89 ms, la connexion est coupée et aucun moteur ne part. Les trois
    relancés sur le même fichier l'ont repris à l'octet près. « Composer un MIDI » et « Composer un MIDI (SkyTNT) »
    n'ont été éprouvés que par la garde, `electron/arret-pendant-telechargement.test.ts`.
