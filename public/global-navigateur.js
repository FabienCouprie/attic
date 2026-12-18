// public/global-navigateur.js — L'objet `global` de Node, pour les modules CommonJS qui l'attendent
// dans le navigateur (notamment `@magenta/music` → `typedarray-pool`).
//
// UN FICHIER, ET NON UN SCRIPT EN LIGNE. Ce polyfill vivait dans `index.html`, entre deux balises
// `<script>`, et c'était le seul script en ligne de l'application construite. La politique du
// document n'admet plus de script en ligne (`electron/politique-securite.cjs`) : servi par son
// fichier, il passe par `'self'`.
//
// CHARGÉ AVANT LE MODULE DE L'APPLICATION : c'est un script classique, exécuté pendant la lecture de
// la page, et un module ne s'exécute qu'après elle.
// @ts-expect-error -- `global` n'existe pas dans le navigateur, et c'est ce que cette ligne éprouve.
if (typeof global === "undefined") {
  // @ts-expect-error -- pour la même raison, `window` ne déclare pas ce nom. `politique-securite.test.ts` relit la ligne.
  window.global = globalThis;
}
