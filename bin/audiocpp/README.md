# audio.cpp

Ce dossier reçoit `audiocpp_cli` d'[audio.cpp](https://github.com/0xShug0/audio.cpp), le moteur
qui transcrit, aligne, sépare, clone et convertit les voix pour une dizaine de composants. Les
bibliothèques `ggml*` l'accompagnent : `ggml-vulkan` pour la carte graphique, et une
`ggml-cpu-*` par jeu d'instructions du processeur.

Les binaires ne sont pas versionnés. Ils vivent sur la release `assets`, à la version épinglée dans
`scripts/outils-manifest.json`, et se récupèrent avec leur empreinte :

```bash
npm run outils              # récupère pour cette plateforme, et vérifie le SHA-256
npm run outils:verifier     # dit ce qui manque, sans rien toucher
```

## Pourquoi il est compilé ici, sous Windows comme sous Linux

L'archive que l'amont publie est compilée pour le processeur de sa machine de construction. Celle
de Windows employait l'AVX-512 : sur un processeur qui ne l'a pas, comme l'i7-10875H, le moteur
s'arrêtait au premier calcul sur le processeur, sans un mot. Celle de Linux mourait de la même
façon sur un Ivy Bridge (`BUILD-LINUX.md`, § 5.6).

Compilé avec toutes les variantes (`ENGINE_ENABLE_CPU_ALL_VARIANTS`), le moteur charge au
lancement la variante la plus rapide que le processeur accepte. Sous Windows, MSVC en construit
neuf ; GCC en construit quatorze sous Linux, `ivybridge`, `piledriver`, `cooperlake`, `zen4` et
`sapphirerapids` en plus.

## Reconstruire depuis la source

```bash
npm run outils:construire audiocpp
```

Sous Windows, cela demande un invite de développeur Visual Studio, `vcvars64.bat` appelé au
préalable pour que `cmake`, `ninja` et `cl.exe` soient dans le chemin, ainsi que le **SDK Vulkan**
(paquet winget `KhronosGroup.VulkanSDK`) et `VULKAN_SDK` posé. Les bibliothèques de Microsoft
viennent du redistribuable du compilateur, `%VCToolsRedistDir%` : le nom de leur dossier,
`Microsoft.VC145.CRT`, change avec la version de Visual Studio, et la recette du manifeste avec lui.
La construction compte environ 1 500 étapes ; `CMAKE_BUILD_PARALLEL_LEVEL` en borne le nombre
simultané, ce qui ménage la mémoire.

Sous Linux, le moteur se compile dans un conteneur Ubuntu 22.04, par
`scripts/outils-linux.sh audiocpp`, qui demande `podman` (`BUILD-LINUX.md`, § 5.6).

Une fois construit, `npm run outils:publier audiocpp` le téléverse sur la release et inscrit
taille et empreinte au manifeste.

## Quand le processeur n'a pas une instruction

Si un exécutable s'arrête quand même sur une instruction que le processeur n'a pas (code
0xC000001D sous Windows, signal `SIGILL` sous Linux), le composant le dit en une phrase au lieu
de montrer la fin de la sortie du moteur. Celle-ci part au journal d'Attic. Voir
`electron/instruction-absente.cjs`.

## Modèles

L'exécutable ne porte aucun poids : les GGUF se téléchargent à part, depuis l'application.
