### Added

- **UN TEXTE DIT D'UNE VOIX PARLÉE SUR LE RYTHME ET LA HAUTEUR D'UNE MÉLODIE : « DIRE UNE MÉLODIE ».** Demande de
  Fabien du 2026-12-21 (« Oui, fais le composant »), le sens contraire de « Une voix devient de la musique ». Le
  composant reçoit une séquence d'une seule voix et un texte français, et rend la voix Siwis du modèle Kokoro, en mono
  à 24 000 Hz, calée sur le début de la séquence.
  - **Le modèle déjà installé, sans rien télécharger.** Kokoro calcule lui-même la durée et la hauteur de ce qu'il dit,
    et n'offre d'entrée ni pour l'une ni pour l'autre. Le composant coupe le modèle en trois morceaux au chargement,
    à ces deux endroits, sans toucher un poids (`audio/onnx-morceaux.ts`) : les durées, puis le timbre, la hauteur et
    la force, puis le son. Entre deux morceaux, les durées et la hauteur deviennent celles de la musique. Sous
    onnxruntime-node, les trois morceaux enchaînés rendent le son du modèle entier au bit près.
  - **La règle.** Les silences de la mélodie la séparent en phrases ; une suite de plus de seize notes sans silence se
    sépare encore après ses notes longues. Le texte se répartit entre ces phrases par le chemin le moins cher : une
    coupe tombe de préférence à un retour à la ligne, puis à une ponctuation, jamais après un article. Dans une
    phrase, chaque voyelle commence sur sa note et les consonnes gardent leur durée ; les notes longues portent les
    syllabes en trop, les notes courtes se joignent à la syllabe d'avant, et la hauteur glisse de l'une à l'autre. Un
    texte trop court laisse la musique finir seule ; plus de huit syllabes par seconde de mélodie est refusé.
  - **Le registre de la voix, relevé sur le son rendu** : une même phrase transposée douze fois atteint son sommet à
    moins d'un demi-ton jusqu'à MIDI 67, et tombe d'une octave dès 68. La mélodie se déplace donc par octaves
    entières vers 36 à 67.
  - **Deux réglages** : « Rythme de la musique », de la voix sur les notes à 100 % à son propre débit à 0 % ;
    « Intervalles », de l'intonation de la mélodie à une seule hauteur.
  - **Deux exemples**, sur l'ordre de Fabien (« à la fin tu génèreras les deux exemples ») : « Une musique devient une
    voix », le menuet en sol de Petzold dit sur quatre lignes de texte, le violon dessous ; « Un instrument parle », le
    même menuet au violoncelle, filtré par le spectre et le contour de la voix. Tous deux sortent de la base du son
    des exemples : la passe de nuit n'a pas le modèle.
  - **Gardes** :
    - `audio/onnx-morceaux.test.ts` coupe un petit modèle écrit octet par octet et compare ses morceaux au
      modèle entier, sous onnxruntime-node ; `audio/parole-melodie/*.test.ts` tiennent les phrases, le
      registre, la répartition du texte et l'intonation ; `plugins/dire-melodie.test.ts` les refus, les
      réglages et les messages dans les deux langues ;
    - `tests-e2e/kokoro-dans-electron.spec.ts` et `modele-absent-dans-electron.spec.ts`, dans l'application
      construite : le composant lit le paquet sur le disque, rend la voix sans réseau, et sans le paquet
      échoue en renvoyant à l'icône des modèles ; `kokoro-provenance.spec.ts` : rien n'est demandé à
      Hugging Face quand le miroir a le paquet.
