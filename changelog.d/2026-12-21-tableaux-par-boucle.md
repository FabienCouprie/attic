### Fixed

- **L'« AMPLIFICATEUR » NE FIGE PLUS L'APPLICATION SUR UN LONG SON, ET LA MÊME CAUSE EST RETIRÉE DE SOIXANTE AUTRES
  ENDROITS.** Demande de Fabien du 2026-12-21 (« L'Amplificateur seul », puis « l'amplificateur sert de test ensuite
  fait les 40 autres »). Sur un son de 3 min 56, l'« Amplificateur » tenait le fil de la page 1,96 s, dont 1,85 s pour
  la seule ligne qui convertit ses gains de décibels en rapports, `Float32Array.from(decibels, (db) => Math.pow(10, db
  / 20))`. `XxxArray.from(source, fonction)` suit le protocole d'itération et range chaque valeur avant de la
  convertir : dans la page d'Electron, sur 10,4 millions d'éléments, il coûte dix fois la même boucle, aux mêmes octets.
  - **L'« Amplificateur »** convertit ses gains en boucle, et ne calcule qu'une puissance tant que le gain ne change
    pas (`depuisDbParEchantillon`, `audio/decibels.ts`) : une seule, sans courbe branchée.
  - **Les cinquante-neuf autres appels** de `Float32Array.from` et `Float64Array.from` avec une fonction, dans
    trente-sept fichiers de `src/`, passent par les boucles de `audio/boucle-de-tableau.ts` : `float32Depuis(source,
    f)`, `float32Par(n, f)` et leurs pareils en Float64. Le dernier, un `Uint8Array` de quatre caractères, s'écrit
    autrement. Ils touchent « Ducking », le dither, la synthèse SMS, la correction de hauteur, les échos modulés, la
    réverbe FDN, la granulation et une trentaine d'autres calculs.
  - **Mesuré dans Electron**, plus long gel de la fenêtre avant et après, « Amplificateur » à −6 dB sur le son du
    « Lecteur MIDI » : 2,71 s puis 0,33 s pour 3 min 56, 1,23 s puis 0,16 s pour 2 min 17, 0,17 s puis 0,09 s pour
    20 s. Sons et pastilles identiques, au bit près pour les sons. Les boucles, mesurées seules sur 10,4 millions
    d'éléments : `v * g`, 1,6 s puis 0,15 s ; `Math.pow(10, v / 20)`, 2,0 s puis 0,37 s ; la forme `{ length: n }`,
    1,1 s puis 0,62 s.
  - **Les mêmes octets** : les boucles rangent chaque valeur par la même conversion, appellent la fonction avec la
    valeur et son rang, dans le même ordre et autant de fois, et lisent une longueur comme `{ length: n }` la lisait.
  - **Garde** : `src/audio/boucle-de-tableau.test.ts` compare chaque boucle à `XxxArray.from` sur NaN, −0, les infinis,
    les nombres que le Float32 ne tient pas, les trous de tableau et les longueurs fractionnaires ou négatives, et
    refuse désormais `XxxArray.from(source, fonction)` dans `src/` ; `src/audio/decibels.test.ts` compte les
    puissances calculées ; `src/plugins/montage.test.ts` compare la sortie de l'« Amplificateur » à son ancien calcul.
    Dix morceaux de la correction, défaits un à un, font chacun tomber un essai au moins.
