// ui/pertes-chargement.ts — Ce qu'un fichier de projet perd en s'ouvrant.
//
// ═══ POURQUOI UN MODULE, ET NON QUINZE LIGNES DANS LE HOOK ═══
//
// CE CALCUL EST LA PARTIE QUI PEUT SE TROMPER. Reconnaître qu'une fiche manque demande de savoir
// qu'un méta du fichier vient d'être enregistré, qu'une bulle repliée n'a pas de fiche au registre,
// qu'une note et un cadre n'en ont jamais eu, et qu'un réglage retiré de la fiche peut être encore
// lu par son exécuteur : cinq exemptions, donc cinq occasions de déclarer perdu ce qui ne l'est pas.
// Un faux rapport est pire que pas de rapport — il envoie chercher une panne qui n'existe pas.
//
// Écrit dans le hook, ce calcul n'aurait pu être éprouvé que par un rendu React. Ici, il se mesure
// directement, avec un registre que le cas fournit.
import type { PerteAuChargement, ReglageScinde } from "../core";

/** Ce qu'il faut savoir d'une fiche pour dire si un réglage enregistré est encore lu. */
export interface FicheMinimale {
  parametres: { nom: string; nomsHerites?: string[]; facteurHerite?: number }[];
  reglagesScindes?: readonly ReglageScinde[];
  /** Les valeurs posées aux nœuds qui portent encore l'ancien identifiant d'une fiche fusionnée. */
  reglagesHerites?: Readonly<Record<string, Readonly<Record<string, number | string>>>>;
  /** Les réglages que la fiche ne déclare plus et que son exécuteur lit encore : pas une perte. */
  anciensReglages?: readonly string[];
}

export interface NoeudCharge {
  id: string;
  data?: { ficheId?: string; parametres?: Record<string, unknown> };
}

/**
 * Les fiches introuvables et les réglages orphelins d'un graphe qui vient d'être chargé.
 *
 * `metasDuFichier` sont les identifiants des métas que le fichier porte lui-même : ils viennent
 * d'être enregistrés, et les tenir pour inconnus signalerait une perte qui n'a pas eu lieu.
 *
 * UN RÉGLAGE QUE LA FICHE NOMME DANS `anciensReglages` N'EST PAS PERDU : elle ne le déclare plus et
 * ne le montre pas, mais son exécuteur le lit encore. C'est « Instrument » de la boîte à groove, lu
 * en repli de ses trois cases par partie. Le dire perdu enverrait chercher une valeur qui agit.
 */
export function pertesDesNoeuds(
  noeuds: NoeudCharge[],
  trouverFiche: (ficheId: string) => FicheMinimale | undefined,
  metasDuFichier: Set<string>,
): Pick<PerteAuChargement, "fiches" | "reglages"> {
  const fiches: string[] = [];
  const reglages: string[] = [];
  for (const n of noeuds) {
    const ficheId = String(n.data?.ficheId ?? "");
    if (!ficheId || sansFiche(ficheId)) continue;
    const def = trouverFiche(ficheId);
    if (!def) {
      if (!metasDuFichier.has(ficheId)) fiches.push(`${n.id} (${ficheId})`);
      continue;
    }
    const lus = new Set([...def.parametres.map((p) => p.nom), ...(def.anciensReglages ?? [])]);
    for (const cle of Object.keys(n.data?.parametres ?? {})) {
      if (!lus.has(cle)) reglages.push(`${n.id} (${ficheId}) · ${cle}`);
    }
  }
  return { fiches, reglages };
}

/**
 * Rend aux réglages d'un graphe chargé le nom qu'ils portent AUJOURD'HUI.
 *
 * ═══ CE QUE CELA RÉPARE ═══
 *
 * Un projet enregistre ses réglages par LIBELLÉ. Renommer un réglage rendait donc injoignable la
 * valeur d'un fichier déjà écrit : le projet rouvert retombait en silence sur le défaut. Depuis le
 * 2026-10-25 le chargement le signalait ; il le RÉCUPÈRE maintenant, quand la fiche déclare le nom
 * d'avant dans `nomsHerites`.
 *
 * ELLE PASSE AVANT LE RAPPORT, et c'est tout l'objet : un réglage traduit n'est plus une perte, et
 * le rapport ne doit pas annoncer ce qui vient d'être retrouvé.
 *
 * TROIS RÈGLES, CHACUNE POUR UN DÉFAUT QU'ELLE EMPÊCHE :
 *
 *   · UN NOM VIVANT NE SE FAIT PAS VOLER. Si le fichier porte déjà le nom d'aujourd'hui, la valeur
 *     héritée est écartée : c'est la plus récente qui vaut, et l'écraser ferait reculer le réglage.
 *   · UN NOM HÉRITÉ QUI EST AUSSI UN NOM VIVANT de la même fiche est ignoré. Il ne devrait pas
 *     exister — un garde le refuse —, mais le respecter ici coûte une ligne et évite qu'une faute
 *     de déclaration vide un réglage en service.
 *   · LE PREMIER DÉCLARANT L'EMPORTE, pour que deux réglages qui revendiqueraient le même ancien
 *     nom ne dépendent pas de l'ordre d'itération d'un objet.
 *
 * ET UN RÉGLAGE QUI A CHANGÉ D'UNITÉ EN MÊME TEMPS QUE DE NOM déclare `facteurHerite` : la valeur
 * numérique trouvée sous l'ancien nom passe au nouveau multipliée par lui, de sorte qu'une seconde
 * enregistrée arrive en mille millisecondes et non en une. Le produit est ramené à quinze chiffres
 * significatifs : 1,1 × 1000 rend 1100,0000000000002 en virgule flottante, et c'est 1100 que
 * l'inspecteur doit montrer.
 *
 * ELLE PARTAGE AUSSI LES ANCIENS RÉGLAGES SCINDÉS, `reglagesScindes` sur la fiche : voir `scinder`.
 * Le compte rendu est celui des valeurs écrites sous un nom d'aujourd'hui.
 */
export function traduireNomsHerites(
  noeuds: NoeudCharge[],
  trouverFiche: (ficheId: string) => FicheMinimale | undefined,
): number {
  let traduits = 0;
  for (const n of noeuds) {
    const parametres = n.data?.parametres;
    const ficheId = String(n.data?.ficheId ?? "");
    if (!parametres || !ficheId || sansFiche(ficheId)) continue;
    const def = trouverFiche(ficheId);
    if (!def) continue;
    const vivants = new Set(def.parametres.map((p) => p.nom));
    const versAujourdhui = new Map<string, { nom: string; facteur?: number }>();
    for (const p of def.parametres) {
      for (const ancien of p.nomsHerites ?? []) {
        if (vivants.has(ancien) || versAujourdhui.has(ancien)) continue;
        versAujourdhui.set(ancien, { nom: p.nom, facteur: p.facteurHerite });
      }
    }
    traduits += scinder(parametres, def.reglagesScindes ?? [], vivants);
    for (const [cle, valeur] of Object.entries(def.reglagesHerites?.[ficheId] ?? {})) {
      if (!(cle in parametres)) { parametres[cle] = valeur; traduits += 1; }
    }
    if (versAujourdhui.size === 0) continue;
    for (const cle of Object.keys(parametres)) {
      const neuf = versAujourdhui.get(cle);
      if (!neuf) continue;
      if (!(neuf.nom in parametres)) { parametres[neuf.nom] = convertir(parametres[cle], neuf.facteur); traduits += 1; }
      delete parametres[cle];
    }
  }
  return traduits;
}

/** Une valeur héritée dans l'unité d'aujourd'hui : multipliée si elle est un nombre et qu'un facteur est déclaré. */
function convertir(valeur: unknown, facteur: number | undefined): unknown {
  if (facteur === undefined || typeof valeur !== "number" || !Number.isFinite(valeur)) return valeur;
  return Number((valeur * facteur).toPrecision(15));
}

/**
 * Partage chaque ancien réglage scindé entre les réglages d'aujourd'hui, puis retire l'ancienne clé.
 *
 * LES RÈGLES DES NOMS HÉRITÉS VALENT ICI, et pour les mêmes raisons : un réglage d'aujourd'hui que
 * le fichier porte déjà garde sa valeur, et seul l'autre côté reçoit sa part ; un ancien nom qui est
 * aussi un nom vivant est ignoré ; une destination qui n'est pas un réglage vivant ne reçoit rien.
 *
 * UNE VALEUR QUI N'EST PAS UN NOMBRE RESTE EN PLACE, et le rapport la dit perdue. La multiplier
 * rendrait `NaN`, que le moteur lirait comme un nombre : pire que le défaut, et sans un mot.
 */
function scinder(
  parametres: Record<string, unknown>, scissions: readonly ReglageScinde[], vivants: ReadonlySet<string>,
): number {
  let ecrits = 0;
  for (const { ancien, vers } of scissions) {
    if (vivants.has(ancien) || !(ancien in parametres)) continue;
    const brut = parametres[ancien];
    const valeur = typeof brut === "number" ? brut : typeof brut === "string" && brut.trim() !== "" ? Number(brut) : NaN;
    if (!Number.isFinite(valeur)) continue;
    for (const [neuf, facteur] of Object.entries(vers)) {
      if (facteur === undefined || !vivants.has(neuf) || neuf in parametres) continue;
      parametres[neuf] = convertir(valeur, facteur);
      ecrits += 1;
    }
    delete parametres[ancien];
  }
  return ecrits;
}

/**
 * Les nœuds qui n'ont pas de fiche au registre, et c'est normal.
 *
 * Une note et un cadre sont des annotations posées sur le canevas ; une bulle repliée a une fiche
 * fabriquée pour elle seule, à partir des ports de ses membres. Aucun des trois n'est une perte.
 */
function sansFiche(ficheId: string): boolean {
  return ficheId === "comment" || ficheId === "frame" || ficheId.startsWith("bulle::");
}
