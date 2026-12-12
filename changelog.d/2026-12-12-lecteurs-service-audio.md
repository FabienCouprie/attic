### Fixed

- **QUAND LE SERVICE AUDIO DE CHROMIUM MEURT PENDANT UNE ÉCOUTE, LE LECTEUR REPREND LÀ OÙ IL ÉTAIT, ET LE CLAVIER ISOMORPHE REJOUE À LA NOTE SUIVANTE.** Décisions D14-C et D15-A de Fabien du 2026-12-12, prises sur la mesure du même jour.
  - **Ce qui se passait, mesuré dans l'application** (Electron, profil jetable, son coupé à la sortie par `--mute-audio`, lecteur au volume 1). Le service audio tué pendant une écoute est relancé seul en moins de 3 s.
    - Le lecteur lève `MediaError` code 3, « PipelineStatus::AUDIO_RENDERER_ERROR ». Attic le prenait pour une source perdue : l'aperçu était réencodé, son adresse révoquée, et la lecture reprenait du début sur un élément neuf.
    - Le journal n'en gardait que « [audio player] error [object MediaError] ».
    - Un contexte audio ouvert passe à `suspended` et y reste jusqu'à un `resume()`. Celui du moteur est repris au run suivant ; celui du Clavier isomorphe ne l'était jamais.
    - Au volume 0, le lecteur ne passe pas par le service : rien ne tombe. La mesure se fait au volume 1.
  - **D14-A, un rendu tombé se recharge sur place** (`ui/lecteur-audio.tsx`). L'erreur de rendu, code 3 et « AUDIO_RENDERER_ERROR » dans le message, se distingue de la perte des octets, qui lève les codes 2 et 4. Le même élément se recharge, revient à sa position et à son volume, et reprend s'il jouait. Une seule reprise par chute : un rendu qui retombe avant d'avoir rejoué laisse le lecteur rechargé à l'arrêt. Les autres erreurs gardent le chemin de la source perdue.
  - **D14-B, l'erreur en texte.** La ligne de la console écrit le code et le message ; une seconde ligne dit la position du rechargement et s'il reprend. Les deux restent des détails du journal, selon la règle D9.
  - **D15-A, le Clavier isomorphe reprend son contexte** (`vues-domaine/ClavierIsomorphe.tsx`) à chaque note, comme la lecture vive, le montage vidéo et la friction du pointeur le font déjà.
  - **Éprouvé dans l'application**, Electron sur le `dist/` de l'arbre, avec un profil jetable et le son coupé à la sortie.
    - L'exemple par défaut a été lancé et son aperçu de 11,5 s joué en boucle au volume 0,8. Le service audio a été tué à 7,44 s : le même élément, à la même adresse, a repris à 7,44 s, au volume 0,8, 90 ms après l'erreur. Tué une seconde fois, il a repris de même.
    - Le journal, en mode détail, lit « [audio player] error 3 PipelineStatus::AUDIO_RENDERER_ERROR: audio render error », puis « le lecteur se recharge à 0:07.44 et reprend ».
    - Un Clavier isomorphe seul : son contexte tourne après une note, passe à `suspended` quand le service est tué, et tourne de nouveau, son temps avançant, après la note suivante. Sans le correctif, rien n'a été éprouvé dans l'application : l'absence de reprise est lue dans le code.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` propre sur les fichiers touchés. Vitest sur `src/ui`, `src/vues-domaine` et `src/docs` : 2 260 cas verts.
  - **Tenu par** `ui/lecteur-audio.test.ts` (6 cas, neuf) et `vues-domaine/ClavierIsomorphe.test.ts` (1 cas, neuf). Cinq défauts ont été plantés en quatre fois, deux ensemble, et chaque plantage a fait tomber des cas. La position non rendue est d'abord passée : le faux `load()` du cas ne remettait pas le temps à zéro, comme le fait celui du navigateur. Il le fait désormais, et ce défaut fait tomber deux cas.
