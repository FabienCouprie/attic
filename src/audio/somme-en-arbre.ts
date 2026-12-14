// audio/somme-en-arbre.ts — Relier des voix à une entrée sans laisser le moteur choisir l'ordre des sommes.
//
// POURQUOI. Chromium additionne les sorties reliées à une même entrée dans un ordre qui change d'un
// rendu à l'autre, et la virgule flottante n'est pas associative : (a + b) + c et (a + c) + b
// diffèrent souvent du dernier bit. Mesuré le 2026-12-14 dans une même page : cent vingt voix reliées
// à la destination d'un `OfflineAudioContext`, et six rendus du même graphe différaient sur quelque
// 122 000 échantillons des 192 000, jusqu'à 1,8e-7 ; le même graphe en arbre, aucun écart sur six
// rendus. Le rythme de Cantor y perdait sa graine : rendu deux fois à la graine 4242, sa crête
// passait de `0.899122119` à `0.899122179`, et `tests-e2e/graines-tenues.spec.ts` le relevait
// (décision N9-A de Fabien).
//
// DEUX TERMES, ET JAMAIS PLUS, à chaque entrée : a + b vaut b + a au bit près, quel que soit l'ordre
// que le moteur choisit. Le gain de chaque nœud de l'arbre vaut 1, et multiplier par 1 est exact.
// Le son ne change que de ces derniers bits ; il cesse seulement d'en changer d'un rendu à l'autre.

/** Ce dont l'arbre a besoin d'un contexte : de quoi fabriquer un nœud de somme. */
export interface FabriqueDeSommes {
  createGain(): AudioNode;
}

/**
 * Relie `voix` à `destination` par un arbre de sommes à deux entrées, voisines deux à deux dans
 * l'ordre donné. Rien n'est relié quand `voix` est vide ; une seule voix est reliée directement.
 */
export function relierEnArbre(ctx: FabriqueDeSommes, voix: readonly AudioNode[], destination: AudioNode): void {
  let niveau = [...voix];
  while (niveau.length > 1) {
    const suivant: AudioNode[] = [];
    for (let i = 0; i < niveau.length; i += 2) {
      if (i + 1 === niveau.length) { suivant.push(niveau[i]); continue; }
      const somme = ctx.createGain();
      niveau[i].connect(somme);
      niveau[i + 1].connect(somme);
      suivant.push(somme);
    }
    niveau = suivant;
  }
  niveau[0]?.connect(destination);
}
