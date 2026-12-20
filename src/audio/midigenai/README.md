# Modules midigenai repris sous licence MIT

`midi.mjs`, `tokenizer.mjs`, `attributes.mjs`, `generator.mjs`, `tasks.mjs` et `midigen-web.mjs`
viennent du dépôt [nicholasbien/midigenai](https://github.com/nicholasbien/midigenai), dossier
`midigenai/web/`, au commit `17c7fb775789089dc848eb13b5fd477657f024ab`, sous licence MIT (voir
`LICENSE` dans ce dossier). Ils gardent le découpage en mesures, l'en-tête d'attributs et le
tokeniseur REMI v5 du modèle.

Trois retouches seulement :

- `midigen-web.mjs` tire son générateur pseudo-aléatoire de `core/hasard.ts` (générateur commun
  d'Attic) au lieu d'une copie locale de mulberry32 ; une même graine reste fidèle, l'amorçage
  diffère de celui de la page de l'auteur ;
- six `catch (e)` inutilisés sont devenus `catch`, pour la règle `no-unused-vars` du dépôt ;
- `barEdges`, dans `tasks.mjs`, donne un tic au moins à la dernière mesure : deux barres arrondies au même
  tic rendaient un écart nul, et la boucle ne finissait pas.

Le reste est d'Attic :

- `morceau.ts` refuse un fichier abîmé avant ces modules, dont la grille de temps se remplirait sans fin, et
  nomme les mesures que le modèle ne connaît pas ;
- `lecture.ts` choisit ce que le modèle lit : les dernières mesures d'un morceau trop long à prolonger, toutes
  les pistes d'un passage à accompagner, ou celles qui tiennent ;
- `assemblage.ts` met les notes écrites dans le morceau reçu, qui garde ses événements et ses canaux. Le fichier
  que les modules de l'auteur composent n'est pas rendu ;
- `taches.ts` enchaîne les deux pour chaque composant, et tient l'instrument demandé : l'auteur le nomme au
  modèle, qui en écrivait souvent un autre.

Le décodeur ONNX, lui, ne tourne pas ici : `client.ts` demande chaque pas au processus de calcul du
moteur (`electron/midigenai.cjs`, ouvert par `electron/moteurs-a-part.cjs`), où reste le cache de clés et
valeurs.
