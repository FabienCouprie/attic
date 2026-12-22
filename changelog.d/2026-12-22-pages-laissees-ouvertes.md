### Fixed

- **L'INSTANTANÉ D'UN ROUGE NE MONTRE PLUS LA PAGE D'UN AUTRE TEST (N23-A).** Le cas « LE TIMBRE CHANGE LE SON »
  de `koch.spec.ts` et de `mandelbrot.spec.ts` ouvrait deux pages sans les fermer : elles vivaient, Attic
  dedans, jusqu'à la fin du worker. Quand la page d'un test rouge ne répond pas en 5 s, Playwright
  photographie le plus ancien contexte encore ouvert : le 2026-12-21, l'instantané de `meta-ungroup:285`
  montrait ainsi un « Mappeur Mandelbrot » qu'il ne pose pas. Chaque page se ferme désormais après son rendu.
  - **Ce que cela apprend sur `meta-ungroup:285`** : sa page ne répondait plus au moment de l'échec, juste
    après « Dégrouper ». Sa cause reste inconnue.
  - **Vérifié** par une sonde temporaire, retirée : derrière Koch et Mandelbrot, 4 contextes restaient
    ouverts, puis 0. Un rouge voulu sur une page figée montrait le Mandelbrot avec l'ancienne spec, et
    n'a plus d'instantané avec la nouvelle. Les deux specs restent vertes.
