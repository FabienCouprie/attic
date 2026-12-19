### Fixed

- **UN SEUL FICHIER MIDI ABÎMÉ FAISAIT ÉCHOUER « LIRE UN CORPUS » SUR UN DOSSIER ENTIER.** L'analyseur
  levait, « Bad MIDI file… », et rien ne l'attrapait. La pièce est maintenant comptée parmi les écartées
  et nommée au rapport, « MIDI illisible », et les autres sont gardées (`src/plugins/lire-corpus.ts`).
  - **Quoi que porte un fichier, sa lecture ne lève plus.** Un MIDI sain de 130 000 notes faisait lui
    aussi tomber le dossier. Il est écarté sous ce que la lecture a dit, « Maximum call stack size
    exceeded », et non comme illisible ; il n'est pas encore lu.
  - **Un MIDI coupé au milieu d'un tempo** ne faisait rien lever et entrait au corpus avec des notes sans
    instant de fin : 9 des 265 coupes d'un même fichier. Il est écarté de même.
  - **Une archive `.mxl` abîmée** était bien écartée, mais sous la raison « [object WebAssembly.Exception] ».
    La raison est maintenant « MusicXML refusé par Verovio : vérifiez la notation. », dans « Lire une
    partition » aussi (`src/plugins/partition-source.ts`).
  - **« Début de boucle collection de séquences »**, qui lit par le même chemin, dit « MIDI illisible »
    au lieu de « fichier illisible », comme le début de boucle MIDI ; son statut et les journaux des fins
    sont inchangés.
  - **Gardes** : cinq cas neufs dans `src/plugins/lire-corpus.test.ts`, et le lot de séquences au cas
    « LE DERNIER FICHIER ILLISIBLE » de `src/plugins/boucles-de-collection.test.ts`. Les corrections ont été
    défaites une à une, de cinq façons, et chacune a fait rougir au moins un cas.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète de 17 088 cas verts, une
    suite rouge faute d'un fichier de modèle absent de l'arbre, verte une fois le fichier prêté ; dans
    Electron, sur un vrai dossier, le corpus garde ses deux pièces saines et le lot écrit les deux fichiers.
