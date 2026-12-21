// ui/options-machine.ts — Les valeurs qu'une machine ajoute à un choix, et qui les fournit.
//
// POURQUOI CE REGISTRE. Un choix déclare ses options dans sa fiche, une fois pour toutes. Certaines
// ne se connaissent qu'à l'exécution de l'application : les cartes graphiques de la machine, que
// DirectML peut prendre. Le réglage déclare un PRÉFIXE (`prefixeMachine`, `core/types.ts`), et le
// domaine dit, ici, qui fournit les valeurs de ce préfixe. Le shell ne sait pas ce qu'est une
// carte : il demande la liste au préfixe, et l'ajoute à celle de la fiche.
//
// OÙ LE DOMAINE DÉCLARE SES SOURCES : à la racine de composition, `src/composition.ts`, comme ses
// genres de paramètre (`ui/widgets-parametre.ts`).
//
// UNE SOURCE QUI ÉCHOUE REND UNE LISTE VIDE, et ne fait pas tomber l'inspecteur : hors de
// l'application de bureau, ou sous Linux pour les cartes de DirectML, il n'y a simplement rien à
// ajouter. La réponse est gardée pour la durée de la page, la machine ne changeant pas de cartes en
// cours de route ; une source déclarée `vivantes` se relit à chaque ouverture.

/** Une valeur offerte par la machine : ce que le réglage enregistre, et ce que la liste affiche. */
export interface OptionMachine {
  valeur: string;
  libelle: string;
}

type Source = () => Promise<readonly OptionMachine[]>;

let sources: Readonly<Record<string, Source>> = {};
const reponses = new Map<string, Promise<readonly OptionMachine[]>>();
const vivantes = new Set<string>();

/**
 * Le domaine déclare qui fournit les valeurs de chaque préfixe. Appelé une fois, avant le premier rendu.
 *
 * `vivantes` DIT QUE LA LISTE CHANGE EN COURS DE ROUTE, comme celle des modèles appris, où chaque
 * apprentissage ajoute un nom : elle se redemande alors à chaque ouverture du réglage.
 */
export function declarerOptionsMachine(declarees: Record<string, Source>, o: { vivantes?: boolean } = {}): void {
  sources = { ...sources, ...declarees };
  for (const prefixe of Object.keys(declarees)) {
    reponses.delete(prefixe);
    if (o.vivantes) vivantes.add(prefixe); else vivantes.delete(prefixe);
  }
}

/** Les valeurs que la machine offre pour ce préfixe ; une liste vide sans source ou sur un échec. */
export function optionsMachine(prefixe: string): Promise<readonly OptionMachine[]> {
  const source = sources[prefixe];
  if (!source) return Promise.resolve([]);
  let reponse = reponses.get(prefixe);
  if (!reponse || vivantes.has(prefixe)) {
    reponse = Promise.resolve()
      .then(source)
      .then((liste) => (Array.isArray(liste) ? liste.filter((o) => typeof o?.valeur === "string" && o.valeur.startsWith(prefixe)) : []))
      .catch(() => []);
    reponses.set(prefixe, reponse);
  }
  return reponse;
}
