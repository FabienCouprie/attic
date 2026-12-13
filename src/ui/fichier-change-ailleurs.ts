// ui/fichier-change-ailleurs.ts — Le projet a-t-il changé sur le disque depuis que cette fenêtre l'a
// lu ou écrit ? (D20-A, décision de Fabien du 2026-12-13)
//
// ═══ MESURÉ DANS L'APPLICATION LA NUIT DU 2026-12-13 ═══
//
// La sauvegarde automatique comparait le graphe à ce que SA fenêtre avait écrit, jamais au disque.
// Deux fenêtres ouvertes sur un même projet s'effaçaient donc l'une l'autre à chaque battement : A
// déplace un nœud et l'écrit, B en déplace un autre et l'écrit, et le premier déplacement revient à sa
// place d'avant sur le disque, alors que l'écran de A le montre toujours. Un changement fait au fichier
// par un autre programme — un éditeur, `git`, un client de synchronisation — disparaissait de même au
// premier geste dans Attic, sans que la fenêtre l'ait jamais montré.
//
// LA RÈGLE : avant d'écrire le fichier courant, on le relit, et l'on n'écrit que s'il porte encore ce
// que cette fenêtre y a lu ou écrit en dernier. Sinon, rien ne s'écrit, et la personne choisit. Voir
// `hooks/usePersistance.ts` et `AvisFichierChangeAilleurs.tsx`.

/**
 * L'empreinte d'un texte : sa longueur et un hachage de 53 bits (cyrb53).
 *
 * PAS CRYPTOGRAPHIQUE, ET IL N'A PAS À L'ÊTRE : elle dit qu'un fichier a changé, non qui l'a changé, et
 * personne n'a intérêt à fabriquer un projet de même empreinte. Synchrone, elle se calcule là où le
 * texte passe, sans `crypto.subtle`. Elle se garde dans l'en-cours, à la place du texte entier.
 */
export function empreinteTexte(texte: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < texte.length; i++) {
    const c = texte.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const h = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return `${texte.length}:${h.toString(36)}`;
}

/** Ce que la relecture demande au pont : `fichier:lire-texte`, qui rend `null` sans fichier. */
interface PontLecture { lireTexte?: (chemin: string) => Promise<unknown> }

/**
 * Le disque porte-t-il autre chose que ce que cette fenêtre connaît ?
 *
 * FAUX QUAND ON NE PEUT PAS LE SAVOIR, et l'écriture se fait alors comme avant : sans empreinte
 * connue (un en-cours d'une version antérieure), sans pont qui lise (le mode web), ou sans fichier sur
 * le disque — il n'y a rien à écraser, et l'écriture le recrée.
 */
export async function changeSurLeDisque(api: PontLecture | undefined, chemin: string | null, connue: string | null): Promise<boolean> {
  if (!chemin || !connue || typeof api?.lireTexte !== "function") return false;
  let disque: unknown;
  try {
    disque = await api.lireTexte(chemin);
  } catch {
    return false;
  }
  if (typeof disque !== "string") return false;
  return empreinteTexte(disque) !== connue;
}

/**
 * L'empreinte que l'en-cours repris garde de son fichier, s'il en reprend un.
 *
 * LA SÉANCE REPRISE AU LANCEMENT SUIVANT EN A BESOIN : sans elle, un projet changé par un autre
 * programme pendant qu'Attic était fermé serait écrasé par le travail que l'en-cours rapporte.
 */
export function empreinteDeLEnCours(encours: string | null | undefined, fichier: string | null | undefined): string | null {
  if (!encours || !fichier) return null;
  try {
    const e = JSON.parse(encours) as { empreinteDisque?: unknown };
    return typeof e.empreinteDisque === "string" ? e.empreinteDisque : null;
  } catch {
    return null;
  }
}
