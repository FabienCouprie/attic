### Changed

- **LA BASE COMPLÈTE DES EMPREINTES TOURNE SUR CHAQUE PULL REQUEST.** Décision E7-A de Fabien, le 2026-12-19.
  - **Ce qui change.** L'étape de `ci.yml` qui lance `tests-e2e/empreintes-catalogue.spec.ts` n'est plus « temporaire ». La passe e2e hebdomadaire continue de rejouer ce spec.
  - **D'où elle vient.** Elle avait été posée pour la seule #718, le temps de voir la base passer sur le coureur de la CI, et devait être retirée avant la fusion. La PR a été fusionnée avec elle.
  - **Ce qu'elle a montré.** Les composants passent sur le coureur comme sur la machine qui a écrit la base. Sur 80 runs entre le 15 et le 18 décembre, elle en a arrêté deux, tous deux sur #723 : cinq sons changés par le retrait des silences, puis un message. La passe hebdomadaire ne les aurait montrés qu'après la fusion.
  - **Ce qu'elle coûte.** De 9 à 14 min, mesurées sur six runs de 32 à 49 min.
  - **Les textes suivent.** `AGENTS.md`, `IMPACT.md`, `ADDING-A-NODE.md`, l'en-tête du spec et celui de `src/docs/couverture-empreintes.test.ts` disaient qu'elle ne tournait que dans la passe hebdomadaire. `IMPACT.md` ne compte plus les épreuves Playwright de la CI : il en annonçait huit, elles étaient quinze.
