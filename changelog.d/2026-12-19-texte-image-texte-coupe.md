### Fixed

- **« TEXTE → IMAGE » DIT QUAND LE TEXTE EST TROP LONG.** Le modèle lit 77 jetons, soit une soixantaine de
  mots anglais ou une quarantaine de mots français. Le reste était ignoré sans un mot : une scène décrite en
  fin de texte manquait à l'image, et rien ne l'expliquait. Le message du nœud cite maintenant les derniers
  mots lus.
  - **Les images ne changent pas** : à texte et graine égaux, quatre images refaites sur le vrai modèle sont
    identiques octet pour octet, textes longs compris.
  - **Trois options que le tokeniseur ne lit pas sont retirées**, ici et dans Stable Audio 3. Elles laissaient
    croire qu'il coupait le texte lui-même ; les jetons sont les mêmes sans elles.
