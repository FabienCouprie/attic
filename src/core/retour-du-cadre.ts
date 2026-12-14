// core/retour-du-cadre.ts — Ce que le retour d'un nœud installé peut porter hors du cadre (D15-A).
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-14 DANS L'APPLICATION CONSTRUITE ═══
//
// Le code d'un nœud installé, écrit par un tiers, tourne dans le cadre isolé. Sa seule voie vers le
// reste de l'application est le retour de son run, et ce retour passait TEL QUEL
// (`{ ...rendu, valeurs }`). Or le moteur lit, dans le retour de tout nœud, le canal `moteur`, fait
// pour les composants livrés : `grapheACreer` pose des nœuds réglés sur le canevas, `paletteARelire`
// relit la palette. Un nœud tiers a fait poser un nœud Python qui portait son propre script. La boîte
// des scripts l'arrêtait au « Lancer » suivant, mais une retouche dans l'éditeur la levait.
//
// ═══ LA RÈGLE (D15-A, décision de Fabien du 2026-12-14) ═══
//
// LE RETOUR EST FILTRÉ À LA FRONTIÈRE : seuls passent `valeurs`, `message`, `erreur`, `affichage` et
// `designe`, chacun dans sa forme. Le canal `moteur` et tout champ inconnu sont jetés, et le
// journal le dit, une fois par nœud. Les composants livrés, qui ne passent pas par le cadre, gardent
// le canal. `affichage` et `designe` ne portent pas de balisage : le document n'injecte de HTML nulle
// part.

/** Les champs qu'un nœud installé peut rendre. */
export const CHAMPS_DU_RETOUR = Object.freeze(["valeurs", "message", "erreur", "affichage", "designe"]);

/** Le retour, réduit à ce qu'un nœud installé peut porter. Les valeurs restent à dé-transporter. */
export interface RetourDuCadre {
  valeurs: unknown[];
  message?: string;
  erreur?: boolean;
  affichage?: Record<string, unknown>;
  designe?: Record<string, unknown>;
}

const objetSimple = (v: unknown): v is Record<string, unknown> => {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

/**
 * Filtre le retour brut du cadre. `jetes` nomme ce qui n'a pas passé : un champ inconnu par son nom,
 * un champ connu de mauvaise forme par son nom suivi de « (forme) ».
 */
export function filtrerLeRetour(brut: unknown): { retour: RetourDuCadre; jetes: string[] } {
  if (!objetSimple(brut)) return { retour: { valeurs: [] }, jetes: brut === undefined ? [] : ["(retour qui n'est pas un objet)"] };
  const jetes = Object.keys(brut).filter((cle) => !CHAMPS_DU_RETOUR.includes(cle));
  const retour: RetourDuCadre = { valeurs: [] };
  if (Array.isArray(brut.valeurs)) retour.valeurs = brut.valeurs;
  else if (brut.valeurs !== undefined) jetes.push("valeurs (forme)");
  if (typeof brut.message === "string") retour.message = brut.message;
  else if (brut.message !== undefined) jetes.push("message (forme)");
  if (typeof brut.erreur === "boolean") retour.erreur = brut.erreur;
  else if (brut.erreur !== undefined) jetes.push("erreur (forme)");
  for (const canal of ["affichage", "designe"] as const) {
    if (objetSimple(brut[canal])) retour[canal] = brut[canal];
    else if (brut[canal] !== undefined) jetes.push(`${canal} (forme)`);
  }
  return { retour, jetes };
}

const dejaDits = new Set<string>();

/** Dit, une fois par nœud et par séance, ce que son retour a perdu à la frontière. */
export function direLesChampsJetes(idNoeud: string, jetes: string[], journal: Pick<Console, "warn"> = console): void {
  if (jetes.length === 0 || dejaDits.has(idNoeud)) return;
  dejaDits.add(idNoeud);
  journal.warn(`[attic] composant installé « ${idNoeud} » : son retour ne porte pas ${jetes.join(", ")}, jeté à la frontière du cadre (D15-A).`);
}
