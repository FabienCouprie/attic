// ui/presse-papiers-noeuds.ts — Ce qu'un copier de nœuds écrit dans le presse-papiers du système.
//
// ═══ LE PRESSE-PAPIERS ÉTAIT UNE VARIABLE DE LA FENÊTRE ═══
//
// Mesuré le 2026-10-29, deux fenêtres ouvertes : Ctrl+C sur un nœud laissait le presse-papiers du
// système intact (mêmes formats, même contenu), et Ctrl+V dans l'autre fenêtre n'ajoutait rien —
// alors qu'il collait dans la première. Les nœuds copiés vivaient dans un `useRef` de l'atelier.
//
// ═══ LA FORME : UN JSON SIGNÉ ═══
//
// Il porte son format et sa version, et un collage n'accepte que lui : un texte quelconque copié
// ailleurs ne devient pas un nœud. Il porte aussi un JETON, tiré à chaque copie. La fenêtre qui a
// copié le garde avec ses nœuds intacts ; si le presse-papiers porte encore ce jeton, c'est d'elle
// que viennent les nœuds collés, médias compris. Ailleurs, seul le JSON passe.
//
// ═══ CE QUI NE TRAVERSE PAS, DÉCIDÉ PAR FABIEN ═══
//
// Un `File`, un `Blob`, un `AudioBuffer` ne traversent pas un JSON, et une adresse `blob:` ne vaut
// que dans la page qui l'a créée. Couper dans une fenêtre et coller dans une autre n'emporte donc que
// les chemins : le média se relit depuis le disque, comme à l'ouverture d'un projet.
//
// ═══ UNE NOTE ET UN CADRE N'ONT PAS DE FICHE, ET NE SONT PAS INCONNUS POUR AUTANT ═══
//
// Le collage refuse, en le nommant, un composant que cette fenêtre ne connaît pas : il arriverait
// sous son identifiant brut, sans un port. La question était posée au seul registre, où une note
// (`comment`) et un cadre (`frame`) n'ont jamais eu de fiche. Relevé par Fabien le 2026-10-31 :
// copier une note ou un cadre ne collait plus rien, et les couper les effaçait.
//
// ═══ UN TEXTE LU NE POSE QUE DES SAISIES, RELEVÉ PAR UNE REVUE LE 2026-12-22 ═══
//
// Le presse-papiers du système est écrit par n'importe quel programme, une page web comprise : un
// texte au bon format y est de la donnée reçue, comme un fichier de projet. Or `data` en était posé
// tel quel sur le nœud, quand l'ouverture d'un projet ne garde que ce qu'un projet écrit depuis le
// 2026-12-06. Un texte fabriqué posait donc ce que seule une exécution dépose, un message, un
// dessin, une adresse de son, et la vue le montrait sans Lancer. Et `data` portait sa propre fiche
// et ses propres réglages, étalés APRÈS ceux de l'élément : le tri jugeait une fiche, le nœud posé
// en portait une autre.
//
// `lireCopie` NE GARDE DONC QUE LES SAISIES QU'UN PROJET CONSERVE, `CHAMPS_ENREGISTRES`, et non
// `CHAMPS_DU_PROJET` : la structure d'un graphe, une bulle par exemple, ne suit pas une copie. UNE
// COPIE FAITE ICI N'Y PERD RIEN, et un cas le tient : toute saisie qui n'est pas un média est
// conservée, et ce qu'un média a de non conservé, un fichier, une adresse `blob:`, ne traversait
// déjà pas le JSON. La fiche et les réglages sont ceux de l'élément, et de lui seul.

import { CHAMPS_ENREGISTRES } from "../core/saisies";
import { identifiantAuHasard } from "./fenetre";

export const FORMAT_PRESSE_PAPIERS = "attic/noeuds";
export const VERSION_PRESSE_PAPIERS = 1;

/** Un nœud copié, placé par rapport au coin haut-gauche de la sélection. */
export interface ElementCopie {
  ficheId: string;
  parametres: Record<string, number | string>;
  width: number;
  height: number;
  data: Record<string, unknown>;
  dx: number;
  dy: number;
}

/** Ce qu'un collage lit. `coupe` : les originaux ont été retirés, les médias sont à relire. */
export interface ContenuCopie { jeton: string; coupe: boolean; elements: ElementCopie[] }

/** Vrai pour ce qui ne survit pas à JSON ou ne vaut que dans cette page. */
function horsJson(v: unknown): boolean {
  if (typeof v === "function") return true;
  if (typeof v === "string") return v.startsWith("blob:");
  if (typeof v !== "object" || v === null) return false;
  if (typeof Blob !== "undefined" && v instanceof Blob) return true;
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return true;
  if (typeof AudioBuffer !== "undefined" && v instanceof AudioBuffer) return true;
  return false;
}

export const nouveauJeton = identifiantAuHasard;

/** Le texte écrit dans le presse-papiers du système. */
export function serialiserCopie(c: ContenuCopie): string {
  return JSON.stringify({
    format: FORMAT_PRESSE_PAPIERS, version: VERSION_PRESSE_PAPIERS,
    jeton: c.jeton, coupe: c.coupe, elements: c.elements,
  }, (_cle, v) => (horsJson(v) ? undefined : v));
}

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Ce qu'un texte lu a le droit de poser sur un nœud : les saisies qu'un projet conserve.
 *
 * SANS LA FICHE NI LES RÉGLAGES, que l'élément porte lui-même : `data` ne les double pas, et ne
 * peut donc pas les contredire.
 */
function dataLu(data: unknown): Record<string, unknown> {
  if (!estObjet(data)) return {};
  return Object.fromEntries(Object.entries(data)
    .filter(([champ]) => CHAMPS_ENREGISTRES.has(champ) && champ !== "ficheId" && champ !== "parametres"));
}

/** Ce que porte le presse-papiers, ou `null` si ce n'est pas une copie de nœuds. */
export function lireCopie(texte: string | null | undefined): ContenuCopie | null {
  if (!texte || texte[0] !== "{") return null;
  let brut: any;
  try { brut = JSON.parse(texte); } catch { return null; }
  if (brut?.format !== FORMAT_PRESSE_PAPIERS || brut.version !== VERSION_PRESSE_PAPIERS) return null;
  if (typeof brut.jeton !== "string" || !Array.isArray(brut.elements)) return null;
  const elements = (brut.elements as any[]).filter((e) => typeof e?.ficheId === "string").map((e) => ({
    ficheId: e.ficheId as string,
    // DES RÉGLAGES SONT UN OBJET : une liste ou un texte n'en sont pas, et le nœud arrive alors avec
    // ceux de son composant, comme à l'ouverture d'un projet (`ui/projet-lu.ts`).
    parametres: estObjet(e.parametres) ? e.parametres as Record<string, number | string> : {},
    width: Number(e.width) || 230, height: Number(e.height) || 200,
    data: dataLu(e.data),
    dx: Number(e.dx) || 0, dy: Number(e.dy) || 0,
  }));
  return { jeton: brut.jeton, coupe: brut.coupe === true, elements };
}

/**
 * Le `data` du nœud qu'un collage pose pour cet élément.
 *
 * LA FICHE ET LES RÉGLAGES DE L'ÉLÉMENT PASSENT EN DERNIER : ce sont eux que `trierCollage` a
 * jugés, et rien de ce que `data` porte ne doit pouvoir les remplacer. Vaut aussi pour la copie
 * gardée par la fenêtre, dont le `data` les double à l'identique.
 */
export function dataDuNoeudColle(element: ElementCopie): Record<string, unknown> {
  return { ...element.data, ficheId: element.ficheId, parametres: { ...element.parametres } };
}

/** Les annotations du canevas : aucune fiche au registre, et rien d'inconnu pour autant. */
export const ANNOTATIONS: ReadonlySet<string> = new Set(["comment", "frame"]);

/** Ce qu'un collage pose, et les fiches qu'il refuse faute que `connue` les trouve au registre. */
export function trierCollage(
  elements: readonly ElementCopie[], connue: (ficheId: string) => boolean,
): { posables: ElementCopie[]; inconnus: string[] } {
  const posable = (e: ElementCopie) => ANNOTATIONS.has(e.ficheId) || connue(e.ficheId);
  return {
    posables: elements.filter(posable),
    inconnus: [...new Set(elements.filter((e) => !posable(e)).map((e) => e.ficheId))],
  };
}

/** Écrit dans le presse-papiers du système. Rend faux si l'écriture est refusée. */
export async function ecrireDansLePressePapiers(texte: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texte);
    return true;
  } catch (e) {
    console.warn("[attic] Copie de nœuds : presse-papiers du système refusé", e);
    return false;
  }
}

/**
 * Lit le presse-papiers du système. Rend `null` si la lecture est refusée — ce qui n'est pas la même
 * chose qu'un presse-papiers qui porte autre chose, et l'appelant les distingue.
 */
export async function lireLePressePapiers(): Promise<string | null> {
  try {
    return await navigator.clipboard.readText();
  } catch (e) {
    console.warn("[attic] Collage de nœuds : presse-papiers du système illisible", e);
    return null;
  }
}
