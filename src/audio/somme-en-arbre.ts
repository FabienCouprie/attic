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
//
// QUI PASSE PAR ICI, depuis les décisions O1-A, O2-A et O3-A de Fabien (2026-12-20) : tout rendu hors
// ligne de `src/audio/` qui relie plus de deux sorties à une même entrée. `tests-e2e/sommes-hors-ligne.ts`
// le relève au banc, et les deux bases d'empreintes refusent un composant qui dépasse deux sans être
// déclaré. DEUX RESTENT DEHORS, dans des bibliothèques : les voix du `PolySynth` de Tone, décision O4-B
// (voir `genererPolySynth`), et les six liens internes de `resonance-audio`, que son propre bruit tiré
// au hasard rend de toute façon irreproductible.

/** Ce dont l'arbre a besoin d'un contexte : de quoi fabriquer un nœud de somme. */
export interface FabriqueDeSommes {
  createGain(): AudioNode;
}

/**
 * Relie `voix` à `destination` par un arbre de sommes à deux entrées, voisines deux à deux dans
 * l'ordre donné. Rien n'est relié quand `voix` est vide ; une seule voix est reliée directement.
 *
 * `canaux` EST À DONNER QUAND LES VOIX N'ONT PAS TOUTES LE MÊME NOMBRE DE CANAUX. Une somme prend
 * sinon le plus grand des deux siens : une piste mono appariée à une stéréo deviendrait stéréo, puis
 * entrerait dans un 5.1 par la gauche et la droite, là où une piste mono y entre par le centre. Fixé
 * au nombre de la destination, chaque voix y est portée d'un coup, comme sans arbre.
 */
export function relierEnArbre(
  ctx: FabriqueDeSommes, voix: readonly AudioNode[], destination: AudioNode, canaux?: number,
): void {
  let niveau = [...voix];
  while (niveau.length > 1) {
    const suivant: AudioNode[] = [];
    for (let i = 0; i < niveau.length; i += 2) {
      if (i + 1 === niveau.length) { suivant.push(niveau[i]); continue; }
      const somme = ctx.createGain();
      if (canaux !== undefined) { somme.channelCount = canaux; somme.channelCountMode = "explicit"; }
      niveau[i].connect(somme);
      niveau[i + 1].connect(somme);
      suivant.push(somme);
    }
    niveau = suivant;
  }
  niveau[0]?.connect(destination);
}

/** Combien d'oscillateurs compte un `MetalSynth` de Tone. */
export const OSCILLATEURS_DU_METAL = 6;

/**
 * Relie en arbre les six oscillateurs d'un `MetalSynth` de Tone à son passe-haut, où Tone les relie
 * un à un. À appeler juste après la construction, avant tout déclenchement.
 *
 * CE QUE CELA RÉPARE, mesuré le 2026-12-14 : le même coup de métal, rendu dans cinq pages neuves,
 * différait sur 115 000 à 135 000 échantillons des 454 230, jusqu'à 2,4e-7, et donnait quatre
 * empreintes. En arbre, une seule, sans aucun écart.
 *
 * `_oscillators` ET `_highpass` SONT DES CHAMPS PRIVÉS DE TONE (lus dans la 14.9.17), et rien ne
 * promet qu'une mise à jour les garde. S'ils manquent, l'aide LÈVE : se taire rendrait le défaut sans
 * que rien ne le dise.
 */
export function relierMetalEnArbre(synthe: object, fabriquerSomme: () => unknown): void {
  const { _oscillators: oscillateurs, _highpass: passeHaut } = synthe as {
    _oscillators?: { disconnect(n: unknown): unknown }[]; _highpass?: unknown;
  };
  if (!Array.isArray(oscillateurs) || oscillateurs.length !== OSCILLATEURS_DU_METAL || !passeHaut) {
    throw new Error("MetalSynth de Tone : les six oscillateurs ou leur passe-haut ne sont plus où on les lisait");
  }
  for (const o of oscillateurs) o.disconnect(passeHaut);
  // Des nœuds de Tone, et non du navigateur : ils se relient par le même `connect`.
  relierEnArbre({ createGain: () => fabriquerSomme() as AudioNode },
    oscillateurs as unknown as AudioNode[], passeHaut as AudioNode);
}
