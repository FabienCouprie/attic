// ui/marque-frontiere.ts — La marque qui fait d'une ligne de la console une erreur du journal d'Attic.
//
// POURQUOI UNE MARQUE. Le journal d'Electron lit la console de la page (D9, `electron/plantages.cjs`)
// et n'y reconnaissait comme erreurs que les lignes préfixées « Uncaught ». Une erreur attrapée par
// une frontière de React n'en porte pas : React 19 l'écrit par un simple `console.error(erreur)`.
// Mesuré le 2026-12-12 dans l'application : la palette tombée dans sa frontière, puis l'atelier
// tombé dans la frontière globale, ne laissaient au journal que des détails éphémères, sans pastille
// et sans ligne dans le fichier. Décision D11-B de Fabien du même jour : les frontières, et l'échec
// du chargement du catalogue qui laisse la page vide, écrivent leur ligne précédée de cette marque.
//
// LE PRINCIPAL EN GARDE UNE COPIE (`MARQUE_FRONTIERE` de `electron/plantages.cjs`) : il ne peut pas
// importer `src/`. Un cas de `electron/plantages.test.ts` relit ce fichier et refuse qu'elles divergent.
export const MARQUE_FRONTIERE = "[attic:frontiere]";
